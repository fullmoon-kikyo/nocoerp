import {
  Boxes,
  Database,
  FolderTree,
  PackagePlus,
  Ruler,
  Warehouse,
} from 'lucide-react';
import { defineAppRoutes } from '@nocobase/app-client/plugins';

export default defineAppRoutes([
  {
    name: 'materialManagement',
    navigation: { title: 'materials.navigation', icon: Boxes },
    children: [
      {
        name: 'materialCategories',
        path: '/materials/categories',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'materials.categories' },
          action: 'access',
        },
        navigation: { title: 'categoryManagement.title', icon: FolderTree },
        breadcrumb: { title: 'categoryManagement.title' },
        componentLoader: () => import('./categories/index.js'),
        children: [
          {
            name: 'categoryMaterialDetail',
            path: 'materials/:id',
            breadcrumb: { title: 'materials.details' },
            presentation: { kind: 'child-page' },
            componentLoader: () => import('./material-form.js'),
          },
          {
            name: 'categoryManagementCreate',
            path: 'create',
            presentation: {
              kind: 'dialog',
              title: 'categoryManagement.create',
            },
            componentLoader: () => import('./category-form.js'),
          },
          {
            name: 'categoryManagementEdit',
            path: ':id/edit',
            presentation: { kind: 'dialog', title: 'categoryManagement.edit' },
            componentLoader: () => import('./categories/edit-form.js'),
          },
          {
            name: 'categoryManagementMove',
            path: ':id/move',
            presentation: { kind: 'dialog', title: 'categoryManagement.move' },
            componentLoader: () => import('./categories/move-form.js'),
          },
          {
            name: 'categoryManagementImport',
            path: 'import',
            presentation: {
              kind: 'dialog',
              title: 'categoryManagement.import',
            },
            componentLoader: () => import('./categories/import-form.js'),
          },
        ],
      },
      {
        name: 'warehouses',
        path: '/materials/warehouses',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'materials.warehouses' },
          action: 'access',
        },
        navigation: { title: 'warehouses.title', icon: Warehouse },
        breadcrumb: { title: 'warehouses.title' },
        componentLoader: () => import('./warehouses/index.js'),
        children: [
          {
            name: 'warehouseCreate',
            path: 'create',
            presentation: { kind: 'dialog', title: 'warehouses.create' },
            componentLoader: () => import('./warehouses/form.js'),
          },
          {
            name: 'warehouseEdit',
            path: ':id/edit',
            presentation: { kind: 'dialog', title: 'warehouses.edit' },
            componentLoader: () => import('./warehouses/form.js'),
          },
          {
            name: 'warehouseMove',
            path: ':id/move',
            presentation: { kind: 'dialog', title: 'warehouses.move' },
            componentLoader: () => import('./warehouses/move-form.js'),
          },
        ],
      },
      {
        name: 'materialUnits',
        path: '/materials/units',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'materials.units' },
          action: 'access',
        },
        navigation: { title: 'units.title', icon: Ruler },
        breadcrumb: { title: 'units.title' },
        componentLoader: () => import('./units/index.js'),
        children: [
          {
            name: 'materialUnitCreate',
            path: 'create',
            presentation: { kind: 'dialog', title: 'units.create' },
            componentLoader: () => import('./units/form.js'),
          },
          {
            name: 'materialUnitEdit',
            path: ':id/edit',
            presentation: { kind: 'dialog', title: 'units.edit' },
            componentLoader: () => import('./units/form.js'),
          },
        ],
      },
      {
        name: 'materialEntry',
        path: '/materials/entry',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'materials.entry' },
          action: 'access',
        },
        navigation: { title: 'materials.entry', icon: PackagePlus },
        breadcrumb: { title: 'materials.entry' },
        componentLoader: () => import('./entry/index.js'),
        children: [
          {
            name: 'materialEntryCreate',
            path: 'create',
            presentation: { kind: 'dialog', title: 'materials.create' },
            componentLoader: () => import('./entry/create-form.js'),
          },
          {
            name: 'materialEntryImport',
            path: 'import',
            presentation: {
              kind: 'dialog',
              title: 'materials.importMaterials',
            },
            componentLoader: () => import('./entry/import-form.js'),
          },
          {
            name: 'materialEntryEdit',
            path: ':id/edit',
            breadcrumb: { title: 'materials.details' },
            presentation: { kind: 'child-page' },
            componentLoader: () => import('./material-form.js'),
          },
        ],
      },
      {
        name: 'materialMasterData',
        path: '/materials/master-data',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'materials.master-data' },
          action: 'access',
        },
        navigation: { title: 'materials.masterData', icon: Database },
        breadcrumb: { title: 'materials.masterData' },
        componentLoader: () => import('./index.js'),
        children: [
          {
            name: 'materialCreate',
            path: 'create',
            breadcrumb: { title: 'materials.newMaterial' },
            presentation: { kind: 'child-page' },
            componentLoader: () => import('./material-form.js'),
          },
          {
            name: 'materialEdit',
            path: ':id/edit',
            breadcrumb: { title: 'materials.details' },
            presentation: { kind: 'child-page' },
            componentLoader: () => import('./material-form.js'),
          },
          {
            name: 'materialCategoryCreate',
            path: 'categories/create',
            presentation: { kind: 'dialog', title: 'materials.newCategory' },
            componentLoader: () => import('./category-form.js'),
          },
        ],
      },
    ],
  },
]);
