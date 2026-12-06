import { warehouseZhCN } from '../../shared/warehouse-locales.js';
import { unitZhCN } from '../../shared/unit-locales.js';
import { categoryZhCN } from '../../shared/category-locales.js';
import type { AppServerResource } from './en-US.js';
import { materialZhCN } from '../../shared/material-locales.js';

const zhCN: AppServerResource = {
  categoryManagement: categoryZhCN,
  units: unitZhCN,
  warehouses: warehouseZhCN,
  materials: materialZhCN,
};

export default zhCN;
