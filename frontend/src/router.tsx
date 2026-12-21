import {
  createRouter,
  createRoute,
  createRootRoute,
  Outlet,
  useRouterState,
  Navigate,
  useNavigate,
} from '@tanstack/react-router';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './views/components/Sidebar';
import { Header } from './views/components/Header';
import { Phase1DashboardView } from './views/pages/phase1/Phase1DashboardView';
import { TargetQuotaView } from './views/pages/phase1/TargetQuotaView';
import { Phase1CustomersView } from './views/pages/phase1/Phase1CustomersView';
import { CustomerDetailView } from './views/pages/phase1/CustomerDetailView';
import { Phase1QuotationsView } from './views/pages/phase1/Phase1QuotationsView';
import { QuotationEditorView } from './views/pages/phase1/QuotationEditorView';
import { QuotationDetailView } from './views/pages/phase1/QuotationDetailView';
import { SalesOrdersView } from './views/pages/phase1/SalesOrdersView';
import { SalesOrderDetailView } from './views/pages/phase1/SalesOrderDetailView';
import { ProductionBoardView } from './views/pages/phase1/ProductionBoardView';
import { DeliveryNotesView } from './views/pages/phase1/DeliveryNotesView';
import { DeliveryNoteDetailView } from './views/pages/phase1/DeliveryNoteDetailView';
import { InvoicesView } from './views/pages/phase1/InvoicesView';
import { InvoiceDetailView } from './views/pages/phase1/InvoiceDetailView';
import { PaymentsView } from './views/pages/phase1/PaymentsView';
import { PaymentTermsView } from './views/pages/PaymentTermsView';
import { CompanyProfileView } from './views/pages/CompanyProfileView';

function ShellLayout() {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const navigate = useNavigate();
  const { roleMeta, canAccessPath, currentUser } = useAuth();

  useEffect(() => {
    document.title = 'Depo Wattana – Phase 1 Sales App';
  }, []);

  useEffect(() => {
    if (currentPath !== '/' && !canAccessPath(currentPath)) {
      navigate({ to: roleMeta.home, replace: true });
    }
  }, [currentPath, canAccessPath, roleMeta.home, navigate]);

  return (
    <div className="erp-layout">
      <Sidebar currentPath={currentPath} />
      <div className="erp-main">
        <Header currentPath={currentPath} />
        <main
          key={`${currentPath}-${currentUser?.username || 'owner'}`}
          style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function RootLayout() {
  return (
    <AuthProvider>
      <ShellLayout />
    </AuthProvider>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <Navigate to="/dashboard" replace />,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  component: Phase1DashboardView,
});

const targetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/target',
  component: TargetQuotaView,
});

const customersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/customers',
  component: Phase1CustomersView,
});

const customerDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/customers/$customerId',
  component: CustomerDetailView,
});

const quotationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/quotations',
  component: Phase1QuotationsView,
});

const quotationNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/quotations/new',
  component: QuotationEditorView,
});

const quotationDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/quotations/$quotationId',
  component: QuotationDetailView,
});

const quotationEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/quotations/$quotationId/edit',
  component: QuotationEditorView,
});

const ordersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders',
  component: SalesOrdersView,
});

const orderDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders/$orderId',
  component: SalesOrderDetailView,
});

const productionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/production',
  component: ProductionBoardView,
});

const deliveriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/deliveries',
  component: DeliveryNotesView,
});

const deliveryDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/deliveries/$dnId',
  component: DeliveryNoteDetailView,
});

const invoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invoices',
  component: InvoicesView,
});

const invoiceDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invoices/$invoiceId',
  component: InvoiceDetailView,
});

const paymentsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/payments',
  component: PaymentsView,
});

const paymentTermsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/payment-terms',
  component: PaymentTermsView,
});

const companyProfileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/company-profile',
  component: CompanyProfileView,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: () => <Navigate to="/settings/payment-terms" replace />,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  dashboardRoute,
  targetRoute,
  customersRoute,
  customerDetailRoute,
  quotationsRoute,
  quotationNewRoute,
  quotationDetailRoute,
  quotationEditRoute,
  ordersRoute,
  orderDetailRoute,
  productionRoute,
  deliveriesRoute,
  deliveryDetailRoute,
  invoicesRoute,
  invoiceDetailRoute,
  paymentsRoute,
  settingsRoute,
  paymentTermsRoute,
  companyProfileRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
});
