from fastapi import APIRouter
from app.api.v1 import (
    customers,
    materials,
    projects,
    quotations,
    dashboard,
    purchasing,
    reports,
    settings,
    sales_users,
    sales_customers,
    sales_quotations,
    sales_orders,
    delivery_notes,
    invoices,
    sales_dashboard,
    sales_search,
)

api_router = APIRouter()

# Legacy routes (preserved)
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["Dashboard"])
api_router.include_router(projects.router, prefix="/projects", tags=["Projects"])
api_router.include_router(quotations.router, prefix="/quotations", tags=["Quotations"])
api_router.include_router(materials.router, prefix="/materials", tags=["Materials & Stock"])
api_router.include_router(customers.router, prefix="/customers", tags=["Customers"])
api_router.include_router(purchasing.router, prefix="/purchasing", tags=["Purchasing & Suppliers"])
api_router.include_router(reports.router, prefix="/reports", tags=["Reports & Analytics"])
api_router.include_router(settings.router, prefix="/settings", tags=["Settings"])

# Phase 1 Depo Wattana Sales App routes
api_router.include_router(sales_users.users_router, prefix="/users", tags=["Phase 1 - Users & Quotas"])
api_router.include_router(sales_users.catalog_router, prefix="/catalog-items", tags=["Phase 1 - Catalog Items"])
api_router.include_router(sales_customers.router, prefix="/sales-customers", tags=["Phase 1 - Customers"])
api_router.include_router(sales_quotations.router, prefix="/sales-quotations", tags=["Phase 1 - Quotations"])
api_router.include_router(sales_orders.router, prefix="/sales-orders", tags=["Phase 1 - Sales Orders"])
api_router.include_router(delivery_notes.router, prefix="/delivery-notes", tags=["Phase 1 - Delivery Notes"])
api_router.include_router(invoices.invoices_router, prefix="/invoices", tags=["Phase 1 - Invoices"])
api_router.include_router(invoices.payments_router, prefix="/payments", tags=["Phase 1 - Payments"])
api_router.include_router(sales_dashboard.router, prefix="/sales-dashboard", tags=["Phase 1 - Dashboard"])
api_router.include_router(sales_search.router, prefix="/search", tags=["Phase 1 - Search"])
