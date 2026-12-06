# Third-party source notices

## NocoITAM

Source: <https://github.com/nocobase/NocoITAM>, commit `30c98511044708616a163a98916aeeada32abf0d`.

The material-category tree and page layout are adapted from NocoITAM's `client/components/itam/tree-view.tsx`, `client/pages/itam/master/master-domain-parts.tsx` and `client/components/itam/detail-page.tsx`. The CSV reader/writer is adapted from `server/providers/itam/csv.ts`.

The extracted TM-01 layouts and tree in `client/components/tree-master-workspace/` retain this provenance and are also used by the warehouse/location page. Its data model, service, authorization and history are application-owned integrations.

NocoITAM is distributed under Apache License 2.0. The license is retained in [LICENSES/NocoITAM-Apache-2.0.txt](LICENSES/NocoITAM-Apache-2.0.txt). Adaptations replace application-specific integrations, use this project's primitives and permissions, localize labels, support phones and validate data. Source files carry modification notices.

The material-entry list and two-column creation-dialog layouts additionally adapt `client/pages/itam/domain-list.tsx`, `client/pages/itam/stock/stock-domain.tsx`, `client/components/itam/data-table.tsx` and `client/components/itam/record-form-dialog.tsx` from commit `87433c19009368698498504e003922d68e23e461`. The application retains its own material model, Core table and overlay components, theme, authorization and transactional submission services.
