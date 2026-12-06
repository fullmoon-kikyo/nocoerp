# Application UI templates

Read this when the user names a template, asks to reuse an existing page, or adds a matching business page.

The application-owned catalogue is [docs/ui/design-system.md](../../docs/ui/design-system.md). **TM-01 — 树形主数据工作台 / Tree Master Workspace** is the confirmed standard for hierarchical master-data maintenance. Its canonical specification is [tree-master-workspace.md](../../docs/ui/templates/tree-master-workspace.md), and its reference implementation is [Material categories](../../client/pages/materials/categories/index.tsx).

- Interpret “TM-01”, “树形主数据工作台”, and “复用物料分类模板” as this same template. For matching new business pages, use it by default and record the selected template in the page design.
- Preserve the confirmed tree/detail layout, navigation state, phone adaptation, themes, accessible controls, draft protection and shared loading/submission behavior. Read the template specification before implementation.
- Bind the target module's own fields, routes, data sources, tab contents, permissions and services. Reuse Core capabilities and existing primitives; keep authorization and record constraints enforced on the server.
- Shared page/column/detail layouts and the tree now live in [tree-master-workspace](../../client/components/tree-master-workspace/index.tsx) and [tree-view](../../client/components/tree-master-workspace/tree-view.tsx). Import the layout with `#components/tree-master-workspace/index`. Material categories and [warehouses/locations](../../client/pages/materials/warehouses/index.tsx) both consume them; keep their structure aligned. Business forms, APIs, constraints and permissions remain module-owned.
- Keep matching pages aligned when changing shared behavior. Update the canonical specification and affected page records for an authorized template change, following the existing frontend workflow.
