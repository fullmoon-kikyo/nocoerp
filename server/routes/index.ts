import type { Application } from '@nocobase/app-server/application';
import type { AppRouteContribution } from '@nocobase/app-server/router';
import warehouseRoutes from './warehouses.js';
import materialUnitRoutes from './material-units.js';
import materialMasterDataRoutes from './material-master-data.js';
import materialEntryRoutes from './material-entry.js';
import materialCategoryRoutes from './material-categories.js';

const routes: readonly AppRouteContribution<Application>[] = [
  warehouseRoutes,
  materialUnitRoutes,
  materialCategoryRoutes,
  materialEntryRoutes,
  materialMasterDataRoutes,
];

export default routes;
