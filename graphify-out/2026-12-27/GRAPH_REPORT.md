# Graph Report - attendance-app  (2026-12-27)

## Corpus Check
- 191 files · ~69,689 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 807 nodes · 1881 edges · 45 communities (43 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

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
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Incident Lists and Filters|Incident Lists and Filters]]
- [[_COMMUNITY_Task Assignment and Lists|Task Assignment and Lists]]
- [[_COMMUNITY_Tester Navigation|Tester Navigation]]
- [[_COMMUNITY_Audit Lists and Cards|Audit Lists and Cards]]
- [[_COMMUNITY_Server Form Validation|Server Form Validation]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Shelf Inspection Navigation|Shelf Inspection Navigation]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Checklist and Damage Presentation|Checklist and Damage Presentation]]
- [[_COMMUNITY_Audit Queries and Routes|Audit Queries and Routes]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 53|Community 53]]

## God Nodes (most connected - your core abstractions)
1. `operationsContext()` - 77 edges
2. `can()` - 67 edges
3. `createClient()` - 56 edges
4. `operationError()` - 50 edges
5. `removeOperationsImages()` - 20 edges
6. `createClient()` - 20 edges
7. `useOperationsDraft()` - 17 edges
8. `getStaffAccess` - 16 edges
9. `uploadOperationsImage()` - 16 edges
10. `canDelete()` - 15 edges

## Surprising Connections (you probably didn't know these)
- `sendAdminTestPush()` --calls--> `runOperationsWorker()`  [INFERRED]
  app/actions/store-ops/notifications.ts → lib/store-ops/worker.ts
- `updateTesterCondition()` --calls--> `can()`  [EXTRACTED]
  app/actions/store-ops/testers.ts → lib/store-ops/permissions.ts
- `TestersPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/page.tsx → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts
- `DamageReportsPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/damage-reports/page.tsx → lib/store-ops/permissions.ts

## Communities (45 total, 2 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.12
Nodes (20): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+12 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.06
Nodes (54): enableNativeNotifications(), postNotification(), notificationProviders(), enableEmployeePush(), headers, notificationRequest(), notificationPath(), createNotificationDispatcher() (+46 more)

### Community 2 - "Shared Operations Types"
Cohesion: 0.20
Nodes (10): loadNotificationFeed(), NotificationItem, NotificationScope, NotificationSnapshot, Feed, NotificationPanelProps, scopeOptions, StandaloneNotificationPanel() (+2 more)

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.31
Nodes (6): Reports(), OperationsReport, reportRange(), reportSchema, getOperationsReport(), uuid

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.10
Nodes (21): EditTesterPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage(), NewDamageReportPage(), NewIncidentPage(), NewRestockRequestPage() (+13 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.29
Nodes (3): EmployeeShelfInspectionsPage(), ShelfInspectionsPage(), ShelfInspectionWithRelations

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.15
Nodes (15): ShelfInspectionDetailProps, statusStyles, uploadAuditImage(), operationError(), removeDraftImage(), addInspectionComment(), approveShelfInspection(), createStoreSection() (+7 more)

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.25
Nodes (6): getDamageReturnList(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.16
Nodes (12): AuditForm(), DamageReportForm(), DamageReportFormProps, IncidentForm(), EmployeeFields(), Store, createAuditTemplate(), DAMAGE_TYPES (+4 more)

### Community 10 - "Community 10"
Cohesion: 0.14
Nodes (12): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, damageSchema, imageUrls, incidentSchema, optionalText, taskSchema (+4 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.22
Nodes (4): TesterDetailPage(), TesterWithRelations, EmployeeTestersPage(), TestersPage()

### Community 13 - "Tester Navigation"
Cohesion: 0.33
Nodes (3): metadata, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.11
Nodes (19): RestockDetailProps, statusStyles, RestockForm(), RestockItemForm, cameraError(), CameraSession, requestCamera(), startAttendanceCamera() (+11 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.16
Nodes (13): ChecklistTemplateForm(), ChecklistTemplateFormProps, IncidentListProps, statusStyles, typeLabels, CHECKLIST_STATUSES, CHECKLIST_TYPES, DAMAGE_REPORT_STATUSES (+5 more)

### Community 16 - "Community 16"
Cohesion: 0.27
Nodes (8): Props, ShelfInspectionForm(), Values, createShelfInspection(), saveInspection(), updateShelfInspection(), useFormDraft(), shelfSchema

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.09
Nodes (6): EmployeeIncidentsPage(), IncidentsPage(), SmartScanBranchSettings, SmartScanSettingsCommand, IncidentWithRelations, createClient()

### Community 18 - "Community 18"
Cohesion: 0.05
Nodes (47): AuditListProps, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, TemplateListProps, AuditDetailViewProps, AuditDetailPage(), Props (+39 more)

### Community 19 - "Community 19"
Cohesion: 0.22
Nodes (5): AuditCardProps, statusStyles, statusStyles, AUDIT_CATEGORIES, AUDIT_STATUSES

### Community 20 - "Community 20"
Cohesion: 0.14
Nodes (11): addTaskComment(), cancelTask(), completeTask(), deleteTask(), deleteTaskAttachment(), saveTaskAttachment(), uploadTaskAttachment(), TaskWithRelations (+3 more)

### Community 21 - "Community 21"
Cohesion: 0.22
Nodes (5): RestockCardProps, statusStyles, RestockListProps, statusStyles, RESTOCK_STATUSES

### Community 22 - "Community 22"
Cohesion: 0.28
Nodes (4): TESTER_CONDITIONS, createClient(), condStyles, TesterListProps

### Community 23 - "Community 23"
Cohesion: 0.16
Nodes (11): EditDamage(), EditIncident(), EditInspection(), EditRestock(), EditTask(), Notifications(), OperationsSettings(), operationsContext() (+3 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.09
Nodes (11): ADMIN_NAV_GROUPS, AdminBadgeKey, AdminNavCounts, AdminNavGroup, AdminNavIconKey, AdminNavItem, EMPTY_ADMIN_COUNTS, AdminOverviewData (+3 more)

### Community 26 - "Community 26"
Cohesion: 0.29
Nodes (5): ShelfInspectionListProps, statusLabels, statusStyles, INSPECTION_STATUSES, getShelfInspectionPage()

### Community 27 - "Community 27"
Cohesion: 0.40
Nodes (3): priorityStyles, statusStyles, TaskCardProps

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (20): Any, AppDelegate, SceneDelegate, Bool, Data, Error, UIScene, UISceneSession (+12 more)

### Community 31 - "Community 31"
Cohesion: 0.06
Nodes (34): DamageReportCardProps, statusStyles, IncidentCardProps, priorityStyles, statusStyles, typeLabels, IncidentDetailProps, statusStyles (+26 more)

### Community 33 - "Community 33"
Cohesion: 0.50
Nodes (4): conditionStyles, expiryBadge(), TesterCard(), TesterCardProps

### Community 39 - "Community 39"
Cohesion: 0.31
Nodes (5): DamageReportListProps, statusStyles, DamageReportsPage(), EmployeeDamageReportsPage(), DamageReportWithRelations

### Community 42 - "Community 42"
Cohesion: 0.13
Nodes (18): InitialPreference, normalizePreference(), OperationsNotificationPreferences(), Preferences, time(), AttendanceAlertMode, OperationsNotificationPreference, defaultOperationsPreference (+10 more)

### Community 46 - "Community 46"
Cohesion: 0.07
Nodes (34): isMissingSchemaError(), StoreOperationsLayout(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata (+26 more)

### Community 53 - "Community 53"
Cohesion: 0.09
Nodes (30): DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), RestockDetail(), ShelfInspectionDetail(), addDamageComment(), approveDamageReport() (+22 more)

## Knowledge Gaps
- **151 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+146 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Push Notification Infrastructure`, `Management Permissions and Creation`, `Restock Approval Workflow`, `Community 39`, `Task Assignment and Lists`, `Community 46`, `Audit Lists and Cards`, `Community 18`, `Community 20`, `Community 53`, `Community 23`, `Community 31`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Community 23` to `Checklists and Shared Uploads`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Audit Execution and Templates`, `Form Draft Recovery`, `Task Completion and Attachments`, `Community 42`, `Audit Lists and Cards`, `Community 16`, `Community 18`, `Community 53`, `Community 26`, `Community 31`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Why does `Database` connect `Community 18` to `Push Notification Infrastructure`, `Shared Operations Types`, `Community 46`, `Shelf Inspection Navigation`, `Community 53`, `Community 22`, `Community 23`, `Checklist and Damage Presentation`, `Community 31`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _151 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Checklists and Shared Uploads` be split into smaller, more focused modules?**
  _Cohesion score 0.12318840579710146 - nodes in this community are weakly interconnected._
- **Should `Push Notification Infrastructure` be split into smaller, more focused modules?**
  _Cohesion score 0.06223358908780904 - nodes in this community are weakly interconnected._
- **Should `Management Permissions and Creation` be split into smaller, more focused modules?**
  _Cohesion score 0.1006006006006006 - nodes in this community are weakly interconnected._