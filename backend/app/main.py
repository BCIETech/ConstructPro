import time
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.models.entities import SalesOrder
from app.services.sales_workflow_service import backfill_contacts, ensure_due_records, standard_term, upgrade_old_standard_terms
import app.models
from app.api.v1 import api_router
import asyncio
from app.services.telegram_service import poll_telegram_updates, telegram_enabled, telegram_notify_middleware

logger = logging.getLogger("uvicorn.error")

def init_db(retries: int = 10, delay: int = 2):
    for i in range(retries):
        try:
            Base.metadata.create_all(bind=engine)
            # Ensure new columns exist on existing databases
            from sqlalchemy import inspect, text
            inspector = inspect(engine)
            table_names = inspector.get_table_names()

            with engine.begin() as conn:
                if "materials" in table_names:
                    existing_cols = [c["name"] for c in inspector.get_columns("materials")]
                    if "barcode" not in existing_cols:
                        conn.execute(text("ALTER TABLE materials ADD COLUMN barcode VARCHAR(100)"))
                    if "product_type" not in existing_cols:
                        conn.execute(text("ALTER TABLE materials ADD COLUMN product_type VARCHAR(100) DEFAULT 'Standard'"))
                    if "category_id" not in existing_cols:
                        conn.execute(text("ALTER TABLE materials ADD COLUMN category_id INTEGER"))

                if "product_categories" in table_names:
                    count_res = conn.execute(text("SELECT count(*) FROM product_categories")).scalar()
                    if count_res == 0:
                        default_categories = [
                            ("ដែក", "ដែក អាលុយមីញ៉ូម និងស៊ុមទ្វារបង្អួច (Steel & Aluminium Profiles)"),
                            ("កាវបិទ", "កាវស៊ីលីកូន និងកាវបិទភ្ជាប់ (Silicone & Adhesives)"),
                            ("កញ្ចក់", "កញ្ចក់សុវត្ថិភាព កញ្ចក់ថ្លា និងកញ្ចក់បន្ទះ (Glass panels)"),
                        ]
                        for name, desc in default_categories:
                            conn.execute(
                                text("INSERT INTO product_categories (name, description, created_at) VALUES (:n, :d, CURRENT_TIMESTAMP)"),
                                {"n": name, "d": desc}
                            )
                        logger.info("Default product categories seeded.")

                    # Synchronize materials category_id if null
                    conn.execute(text("""
                        UPDATE materials 
                        SET category_id = (SELECT id FROM product_categories WHERE product_categories.name = materials.category LIMIT 1)
                        WHERE category_id IS NULL AND category IS NOT NULL
                    """))

                if "customers" in table_names:
                    existing_cols = [c["name"] for c in inspector.get_columns("customers")]
                    cust_migrations = [
                        ("province", "VARCHAR(100) DEFAULT 'Phnom Penh'"),
                        ("customer_type", "VARCHAR(50) DEFAULT 'Retail'"),
                        ("lead_source", "VARCHAR(50) DEFAULT 'Facebook'"),
                        ("default_payment_term_id", "INTEGER"),
                        ("credit_limit", "FLOAT DEFAULT 0.0"),
                        ("salesperson", "VARCHAR(100)"),
                    ]
                    for col_name, col_def in cust_migrations:
                        if col_name not in existing_cols:
                            conn.execute(text(f"ALTER TABLE customers ADD COLUMN {col_name} {col_def}"))

                if "quotations" in table_names:
                    existing_cols = [c["name"] for c in inspector.get_columns("quotations")]
                    quote_migrations = [
                        ("version", "INTEGER DEFAULT 1"),
                        ("salesperson", "VARCHAR(100)"),
                        ("payment_term_id", "INTEGER"),
                        ("quote_date", "VARCHAR(20)"),
                        ("valid_until_date", "VARCHAR(20)"),
                        ("site_address", "TEXT"),
                        ("discount_percent", "FLOAT DEFAULT 0.0"),
                        ("vat_enabled", "BOOLEAN DEFAULT FALSE"),
                        ("vat_percent", "FLOAT DEFAULT 10.0"),
                        ("rejection_reason", "VARCHAR(255)"),
                        ("sales_order_id", "INTEGER"),
                        ("contact_persons", "TEXT"),
                    ]
                    for col_name, col_def in quote_migrations:
                        if col_name not in existing_cols:
                            conn.execute(text(f"ALTER TABLE quotations ADD COLUMN {col_name} {col_def}"))

                for tbl, cols in {
                    "sales_orders": [
                        ("customer_po_number", "VARCHAR(100)"),
                        ("deposit_confirmed", "BOOLEAN DEFAULT FALSE"),
                        ("deposit_confirmed_by", "VARCHAR(100)"),
                        ("deposit_confirm_note", "VARCHAR(255)"),
                        ("revision", "INTEGER DEFAULT 0"),
                        ("cancel_reason", "VARCHAR(255)"),
                        ("vat_percent", "FLOAT DEFAULT 10.0"),
                        ("contact_persons", "TEXT"),
                        ("total_cost", "FLOAT"),
                    ],
                    "invoices": [
                        ("voided", "BOOLEAN DEFAULT FALSE"),
                        ("void_reason", "VARCHAR(255)"),
                    ],
                }.items():
                    if tbl in table_names:
                        have = [c["name"] for c in inspector.get_columns(tbl)]
                        for col_name, col_def in cols:
                            if col_name not in have:
                                conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN {col_name} {col_def}"))

                if "app_users" in table_names:
                    user_count = conn.execute(text("SELECT count(*) FROM app_users")).scalar()
                    if user_count == 0:
                        default_users = [
                            ("owner", "Mr. Saravuth", "Owner", 0.0),
                            ("Rotha", "Rotha", "Sales", 15000.0),
                            ("pm", "Bunthon", "Project Manager", 0.0),
                        ]
                        for uname, fname, role, quota in default_users:
                            conn.execute(
                                text("INSERT INTO app_users (username, full_name, role, monthly_quota, is_active, created_at) VALUES (:u, :f, :r, :q, TRUE, CURRENT_TIMESTAMP)"),
                                {"u": uname, "f": fname, "r": role, "q": quota}
                            )
                        logger.info("Default Phase 1 role accounts initialized (3 accounts).")

                if "app_users" in table_names:
                    # Existing databases: rename Production role, retire removed roles (kept inactive, not deleted, for history)
                    conn.execute(text("UPDATE app_users SET role = 'Project Manager' WHERE role = 'Production'"))
                    conn.execute(text("UPDATE app_users SET is_active = FALSE WHERE role IN ('Sales Manager', 'Accountant')"))

                if "catalog_items" in table_names:
                    item_count = conn.execute(text("SELECT count(*) FROM catalog_items")).scalar()
                    if item_count == 0:
                        default_items = [
                            ("SW-01", "បង្អួចរអិលអាលុយមីញ៉ូម", "Sliding window – Alu 1.2mm, 5mm clear glass", "m²", 65.0, "Window"),
                            ("CW-01", "បង្អួចបើកចំហៀង", "Casement window – Alu 1.4mm, 6mm tinted glass", "m²", 78.0, "Window"),
                            ("SD-01", "ទ្វាររអិលអាលុយមីញ៉ូម", "Sliding door – Alu 1.5mm, 8mm tempered glass", "m²", 92.0, "Door"),
                            ("GD-10", "ទ្វារកញ្ចក់សុវត្ថិភាព ១០មម", "Frameless tempered glass door 10mm + floor spring", "set", 850.0, "Door"),
                            ("GP-10", "ជញ្ជាំងកញ្ចក់ ១០មម", "Glass partition – 10mm tempered", "m²", 58.0, "Partition"),
                            ("SK-08", "ដំបូលកញ្ចក់ Skylight", "Skylight – laminated 8.38mm on steel frame", "m²", 120.0, "Roof"),
                            ("KC-01", "ទូចង្ក្រានបាយអាលុយមីញ៉ូម (ក្រោម)", "Aluminium kitchen cabinet – lower", "m", 190.0, "Furniture"),
                            ("KC-02", "ទូចង្ក្រានបាយអាលុយមីញ៉ូម (លើ)", "Aluminium kitchen cabinet – upper", "m", 150.0, "Furniture"),
                            ("WD-01", "ទូខោអាវអាលុយមីញ៉ូម", "Aluminium wardrobe with glass doors", "m", 210.0, "Furniture"),
                            ("MN-01", "សំណាញ់មូសរអិល", "Sliding mosquito net", "m²", 18.0, "Accessory"),
                            ("SG-01", "បន្ទប់ទឹកកញ្ចក់", "Shower glass enclosure 8mm", "set", 420.0, "Bathroom"),
                            ("SV-IN", "សេវាដំឡើង", "Installation service", "lot", 0.0, "Service"),
                            ("SV-DL", "សេវាដឹកជញ្ជូន", "Delivery (free – 25 provinces)", "lot", 0.0, "Service"),
                        ]
                        for code, kh, en, uom, price, cat in default_items:
                            conn.execute(
                                text("INSERT INTO catalog_items (code, name_kh, name_en, uom, unit_price, category, is_active, created_at) VALUES (:c, :kh, :en, :u, :p, :cat, TRUE, CURRENT_TIMESTAMP)"),
                                {"c": code, "kh": kh, "en": en, "u": uom, "p": price, "cat": cat}
                            )
                        logger.info("Default bilingual catalog items initialized.")

            logger.info("Database tables initialized successfully.")
            return
        except Exception as e:
            logger.warning(f"Database connection attempt {i+1}/{retries} failed: {e}. Retrying in {delay}s...")
            time.sleep(delay)
    raise RuntimeError("Failed to connect to the database after multiple retries.")

def ensure_standard_term():
    """The one payment term new quotations and orders use; safe to run on every start."""
    db = SessionLocal()
    try:
        standard_term(db)
        upgrade_old_standard_terms(db)
        db.commit()
    except Exception:
        logger.exception("Could not create the standard payment term")
    finally:
        db.close()


def backfill_due_records():
    """Orders that reached a payment stage before records were automatic; safe to run on every start."""
    db = SessionLocal()
    try:
        for so in db.query(SalesOrder).filter(SalesOrder.stage != "Cancelled").all():
            ensure_due_records(db, so)
        db.commit()
    except Exception:
        logger.exception("Could not create missing payment-due records")
    finally:
        db.close()


def backfill_main_contacts():
    """Customers from before multiple contacts get their main contact; safe to run on every start."""
    db = SessionLocal()
    try:
        backfill_contacts(db)
        db.commit()
    except Exception:
        logger.exception("Could not create missing main contacts")
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize clean database schema on startup
    init_db()
    ensure_standard_term()
    backfill_due_records()
    backfill_main_contacts()
    poller = asyncio.create_task(poll_telegram_updates()) if telegram_enabled() else None
    yield
    if poller:
        poller.cancel()

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="ConstructPro - Window & House Material Manufacturing and Installation Management System",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# Telegram notifications (background task after the response; no-op without token)
app.middleware("http")(telegram_notify_middleware)

# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API V1 routes
app.include_router(api_router, prefix=settings.API_V1_STR)

@app.get("/health", tags=["System"])
def health_check():
    return {"status": "ok", "service": settings.PROJECT_NAME}
