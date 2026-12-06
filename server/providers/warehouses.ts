import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  warehouseNodes,
  warehouseEvents,
  warehouseResource,
} from '../warehouses/resources.js';
export default class WarehouseProvider extends ServiceProvider<Application> {
  readonly name = 'app/warehouses';
  override boot() {
    const authz = this.app.container.resolve(authorizationToken);
    authz.database.collections.add({
      name: warehouseNodes,
      title: { key: 'warehouses.title', ns: 'nocoerp-app' },
    });
    authz.database.collections.add({
      name: warehouseEvents,
      title: { key: 'warehouses.history', ns: 'nocoerp-app' },
    });
    authz.compositeResources.define(warehouseResource);
    authz.ui.place(
      { type: 'composite', id: 'masterData.warehouses' },
      { section: 'materials' },
    );
    return Promise.resolve();
  }
}
