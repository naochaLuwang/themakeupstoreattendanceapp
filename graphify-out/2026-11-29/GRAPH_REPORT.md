# Graph Report - attendance-app  (2026-11-28)

## Corpus Check
- 183 files · ~60,144 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 703 nodes · 1703 edges · 47 communities (43 shown, 4 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `23dabb3b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Checklists and Shared Uploads|Checklists and Shared Uploads]]
- [[_COMMUNITY_Push Notification Infrastructure|Push Notification Infrastructure]]
- [[_COMMUNITY_Shared Operations Types|Shared Operations Types]]
- [[_COMMUNITY_Detail Actions and Transport|Detail Actions and Transport]]
- [[_COMMUNITY_Management Permissions and Creation|Management Permissions and Creation]]
- [[_COMMUNITY_Restock Approval Workflow|Restock Approval Workflow]]
- [[_COMMUNITY_Audit Execution and Templates|Audit Execution and Templates]]
- [[_COMMUNITY_Reports and Exports|Reports and Exports]]
- [[_COMMUNITY_Form Draft Recovery|Form Draft Recovery]]
- [[_COMMUNITY_Task Completion and Attachments|Task Completion and Attachments]]
- [[_COMMUNITY_Incidents and Private Media|Incidents and Private Media]]
- [[_COMMUNITY_Incident Lists and Filters|Incident Lists and Filters]]
- [[_COMMUNITY_Task Assignment and Lists|Task Assignment and Lists]]
- [[_COMMUNITY_Tester Navigation|Tester Navigation]]
- [[_COMMUNITY_Audit Lists and Cards|Audit Lists and Cards]]
- [[_COMMUNITY_Server Form Validation|Server Form Validation]]
- [[_COMMUNITY_Tester Status Cards|Tester Status Cards]]
- [[_COMMUNITY_Shelf Inspection Navigation|Shelf Inspection Navigation]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Restock Lists and Cards|Restock Lists and Cards]]
- [[_COMMUNITY_Damage Approval Workflow|Damage Approval Workflow]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Checklist and Damage Presentation|Checklist and Damage Presentation]]
- [[_COMMUNITY_Audit Queries and Routes|Audit Queries and Routes]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Operations Navigation|Operations Navigation]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]

## God Nodes (most connected - your core abstractions)
1. `operationsContext()` - 75 edges
2. `can()` - 67 edges
3. `createClient()` - 56 edges
4. `operationError()` - 48 edges
5. `removeOperationsImages()` - 20 edges
6. `createClient()` - 20 edges
7. `useOperationsDraft()` - 17 edges
8. `uploadOperationsImage()` - 16 edges
9. `canDelete()` - 15 edges
10. `runOperation()` - 13 edges

## Surprising Connections (you probably didn't know these)
- `updateTesterCondition()` --calls--> `can()`  [EXTRACTED]
  app/actions/store-ops/testers.ts → lib/store-ops/permissions.ts
- `TestersPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/page.tsx → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts
- `RestockingPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/restocking/page.tsx → lib/store-ops/permissions.ts
- `DamageReportsPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/damage-reports/page.tsx → lib/store-ops/permissions.ts

## Communities (47 total, 4 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.14
Nodes (16): HistoryItem, Checklist, ChecklistItem, Template, completeChecklistItem(), completeDailyChecklist(), createTemplate(), getChecklistHistory() (+8 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.05
Nodes (59): changeEmployeeRole(), changeSchema, labels, Role, EmployeesPage(), createServiceClient(), getAdminClient(), getStaffAccess (+51 more)

### Community 2 - "Shared Operations Types"
Cohesion: 0.09
Nodes (27): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+19 more)

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.08
Nodes (35): DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), IncidentDetailProps, statusStyles, typeLabels, RestockDetail() (+27 more)

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.11
Nodes (19): EditTesterPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage(), NewDamageReportPage(), NewIncidentPage(), NewRestockRequestPage() (+11 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.14
Nodes (16): RestockDetailProps, statusStyles, cameraError(), CameraSession, requestCamera(), startAttendanceCamera(), approveRestockRequest(), completeRestockRequest() (+8 more)

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.13
Nodes (18): enableNativeNotifications(), postNotification(), enableEmployeePush(), loadNotificationFeed(), NotificationItem, NotificationScope, NotificationSnapshot, Feed (+10 more)

### Community 7 - "Reports and Exports"
Cohesion: 0.15
Nodes (12): Reports(), getDamageReturnList(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels, OperationsReport (+4 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.21
Nodes (9): AuditForm(), EmployeeFields(), Store, RestockForm(), RestockItemForm, createAuditTemplate(), useOperationsDraft(), TesterForm() (+1 more)

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.13
Nodes (14): encode(), prepareImage(), ImageUploadProps, addTaskComment(), cancelTask(), completeTask(), deleteTask(), deleteTaskAttachment() (+6 more)

### Community 10 - "Incidents and Private Media"
Cohesion: 0.09
Nodes (15): DamageReportCardProps, statusStyles, IncidentCardProps, priorityStyles, statusStyles, typeLabels, GET(), ShelfInspectionCardProps (+7 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.17
Nodes (10): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, getEmployees(), updateTask(), TaskForm(), TaskFormProps, priorityTableStyles (+2 more)

### Community 13 - "Tester Navigation"
Cohesion: 0.33
Nodes (3): metadata, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.20
Nodes (10): statusStyles, ChecklistTemplateForm(), ChecklistTemplateFormProps, AUDIT_CATEGORIES, AUDIT_STATUSES, CHECKLIST_STATUSES, CHECKLIST_TYPES, DEFAULT_CLOSING_ITEMS (+2 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.18
Nodes (9): IncidentForm(), IncidentFormProps, typeLabels, IncidentListProps, statusStyles, typeLabels, INCIDENT_PRIORITIES, INCIDENT_STATUSES (+1 more)

### Community 16 - "Tester Status Cards"
Cohesion: 0.50
Nodes (4): conditionStyles, expiryBadge(), TesterCard(), TesterCardProps

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.10
Nodes (3): SmartScanBranchSettings, SmartScanSettingsCommand, createClient()

### Community 18 - "Community 18"
Cohesion: 0.22
Nodes (3): EmployeeRestockingPage(), RestockingPage(), RestockRequestWithRelations

### Community 19 - "Community 19"
Cohesion: 0.21
Nodes (8): EmployeeShelfInspectionsPage(), ShelfInspectionsPage(), ShelfInspectionDetailProps, ShelfInspectionListProps, statusLabels, statusStyles, getShelfInspectionPage(), ShelfInspectionWithRelations

### Community 20 - "Community 20"
Cohesion: 0.24
Nodes (5): TesterWithRelations, EmployeeTestersPage(), TestersPage(), condStyles, TesterListProps

### Community 21 - "Restock Lists and Cards"
Cohesion: 0.22
Nodes (5): RestockCardProps, statusStyles, RestockListProps, statusStyles, RESTOCK_STATUSES

### Community 22 - "Damage Approval Workflow"
Cohesion: 0.22
Nodes (3): EmployeeIncidentsPage(), IncidentsPage(), IncidentWithRelations

### Community 23 - "Community 23"
Cohesion: 0.15
Nodes (16): Props, Values, INSPECTION_STATUSES, createShelfInspection(), createStoreSection(), deleteStoreSection(), getStoreSections(), saveInspection() (+8 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.21
Nodes (6): DamageReportListProps, statusStyles, ShelfInspectionForm(), DAMAGE_REPORT_STATUSES, useFormDraft(), createClient()

### Community 26 - "Community 26"
Cohesion: 0.40
Nodes (4): DamageReportForm(), DamageReportFormProps, DAMAGE_TYPES, uploadDamageImage()

### Community 27 - "Community 27"
Cohesion: 0.09
Nodes (21): AuditListProps, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, TemplateListProps, AuditDetailViewProps, AuditDetailPage(), Props (+13 more)

### Community 29 - "Community 29"
Cohesion: 0.09
Nodes (18): Any, AppDelegate, SceneDelegate, Bool, UIScene, UISceneSession, UIWindow, UIScene (+10 more)

### Community 33 - "Community 33"
Cohesion: 0.17
Nodes (9): EditDamage(), EditIncident(), EditInspection(), EditRestock(), EditTask(), Notifications(), OperationsSettings(), operationsContext() (+1 more)

### Community 34 - "Community 34"
Cohesion: 0.24
Nodes (8): operationError(), uploadIncidentImage(), removeDraftImage(), Permission, saveOperationsSettings(), uploadInspectionImage(), uploadOperationsImage(), validImage()

### Community 39 - "Community 39"
Cohesion: 0.19
Nodes (7): TesterDetailPage(), deleteTester(), logTesterAction(), markNeedsReplacement(), updateTesterCondition(), conditionStyles, TesterDetailProps

### Community 40 - "Community 40"
Cohesion: 0.22
Nodes (3): DamageReportsPage(), EmployeeDamageReportsPage(), DamageReportWithRelations

### Community 41 - "Community 41"
Cohesion: 0.25
Nodes (4): statusStyles, addInspectionComment(), approveShelfInspection(), deleteShelfInspection()

### Community 42 - "Community 42"
Cohesion: 0.40
Nodes (3): priorityStyles, statusStyles, TaskCardProps

## Knowledge Gaps
- **115 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+110 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `operationsContext()` connect `Community 33` to `Checklists and Shared Uploads`, `Community 34`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Restock Approval Workflow`, `Audit Execution and Templates`, `Reports and Exports`, `Form Draft Recovery`, `Community 41`, `Incidents and Private Media`, `Community 19`, `Community 23`, `Community 27`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Push Notification Infrastructure`, `Community 34`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Shared Operations Types`, `Community 39`, `Community 40`, `Task Completion and Attachments`, `Incidents and Private Media`, `Community 18`, `Community 19`, `Community 20`, `Damage Approval Workflow`, `Community 27`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **Why does `can()` connect `Management Permissions and Creation` to `Community 33`, `Community 34`, `Detail Actions and Transport`, `Community 39`, `Community 40`, `Task Completion and Attachments`, `Task Assignment and Lists`, `Community 18`, `Community 19`, `Community 20`, `Damage Approval Workflow`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _115 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Checklists and Shared Uploads` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
- **Should `Push Notification Infrastructure` be split into smaller, more focused modules?**
  _Cohesion score 0.054203180785459264 - nodes in this community are weakly interconnected._
- **Should `Shared Operations Types` be split into smaller, more focused modules?**
  _Cohesion score 0.0907563025210084 - nodes in this community are weakly interconnected._