import sys
import os

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend root, for `app`
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # sibling seed modules

from app.core.database import Base, engine
from seed_khmer_data import seed_khmer_database
from seed_purchasing import seed_purchasing_data
from seed_operational_analytics import enrich_operational_data

def init_clean_db():
    print("Initializing database schema...")
    Base.metadata.create_all(bind=engine)
    # Order matters: base data first, then purchasing and analytics that build on it.
    for step in (seed_khmer_database, seed_purchasing_data, enrich_operational_data):
        print(f"Running {step.__name__}...")
        step()

if __name__ == "__main__":
    init_clean_db()
