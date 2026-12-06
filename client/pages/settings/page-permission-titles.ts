import type { PagePermissionTitles } from './page-permissions.js';

/** Permission labels for application pages without navigation/breadcrumb titles (including overlays).
 * Keys are existing route names; values are application translation keys.
 * Do not add navigation/breadcrumbs or change authorization ids just to name a permission.
 */
export const pagePermissionTitles: PagePermissionTitles = {
  warehouseCreate: 'warehouses.create',
  warehouseEdit: 'warehouses.edit',
  warehouseMove: 'warehouses.move',
  materialUnitCreate: 'units.create',
  materialUnitEdit: 'units.edit',
  materialEntryCreate: 'materials.create',
  materialEntryImport: 'materials.importMaterials',
  categoryManagementCreate: 'categoryManagement.create',
  categoryManagementEdit: 'categoryManagement.edit',
  categoryManagementMove: 'categoryManagement.move',
  categoryManagementImport: 'categoryManagement.import',
  materialCategoryCreate: 'materials.newCategory',
  // The template detail drawer shares the list page grant.
  notificationTemplate: 'settings.notificationTemplates',
};
