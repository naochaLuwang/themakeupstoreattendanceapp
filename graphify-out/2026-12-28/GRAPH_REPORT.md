# Graph Report - attendance-app  (2026-12-28)

## Corpus Check
- 193 files · ~72,484 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 813 nodes · 1893 edges · 55 communities (52 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Checklists and Shared Uploads|Checklists and Shared Uploads]]
- [[_COMMUNITY_Push Notification Infrastructure|Push Notification Infrastructure]]
- [[_COMMUNITY_Community 2|Community 2]]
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
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 47|Community 47]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 54|Community 54]]

## God Nodes (most connected - your core abstractions)
1. `operationsContext()` - 77 edges
2. `can()` - 67 edges
3. `createClient()` - 57 edges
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
- `TasksPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/tasks/page.tsx → lib/store-ops/permissions.ts
- `TestersPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/page.tsx → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts

## Communities (55 total, 3 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.14
Nodes (16): IncidentDetailProps, statusStyles, typeLabels, deleteDamageImage(), deleteDamageReport(), addIncidentComment(), assignIncident(), createIncident() (+8 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.14
Nodes (15): StoreOperationsLayout(), DashboardCard, StoreOpsDashboard(), toneClass, ModuleItem, modules, StoreOpsNavProps, getStoreOpsDashboardData() (+7 more)

### Community 2 - "Community 2"
Cohesion: 0.22
Nodes (3): EmployeeIncidentsPage(), IncidentFilters, IncidentWithRelations

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.14
Nodes (13): defaultPreferences, defaultReminderTiming, DeviceRegistration, Metadata, NotificationAdminData, NotificationDevice, NotificationError, OperationsQueueStatus (+5 more)

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.12
Nodes (17): DamageReportsPage(), EmployeeDamageReportsPage(), EditTesterPage(), IncidentsPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage() (+9 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.50
Nodes (4): uploadChecklistPhoto(), uploadTaskAttachment(), uploadOperationsImage(), validImage()

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.19
Nodes (13): Props, ShelfInspectionForm(), Values, createShelfInspection(), createStoreSection(), deleteStoreSection(), getStoreSections(), saveInspection() (+5 more)

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.31
Nodes (6): Reports(), OperationsReport, reportRange(), reportSchema, getOperationsReport(), uuid

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.19
Nodes (10): AuditForm(), DamageReportForm(), DamageReportFormProps, EmployeeFields(), Store, createAuditTemplate(), AUDIT_CATEGORIES, uploadDamageImage() (+2 more)

### Community 10 - "Community 10"
Cohesion: 0.15
Nodes (9): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, priorityStyles, statusStyles, TaskCardProps, priorityTableStyles, statusStyles (+1 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.22
Nodes (4): TesterDetailPage(), TesterWithRelations, EmployeeTestersPage(), TestersPage()

### Community 13 - "Tester Navigation"
Cohesion: 0.32
Nodes (4): metadata, ModuleBadge, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.13
Nodes (18): RestockDetailProps, statusStyles, RestockForm(), RestockItemForm, cameraError(), CameraSession, requestCamera(), startAttendanceCamera() (+10 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.20
Nodes (10): ChecklistTemplateForm(), ChecklistTemplateFormProps, DamageReportListProps, statusStyles, CHECKLIST_STATUSES, CHECKLIST_TYPES, DAMAGE_REPORT_STATUSES, DAMAGE_TYPES (+2 more)

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.09
Nodes (5): SmartScanBranchSettings, SmartScanSettingsCommand, TaskWithRelations, createClient(), TasksPage()

### Community 18 - "Community 18"
Cohesion: 0.10
Nodes (27): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+19 more)

### Community 19 - "Community 19"
Cohesion: 0.25
Nodes (4): AuditCardProps, statusStyles, statusStyles, AUDIT_STATUSES

### Community 20 - "Community 20"
Cohesion: 0.15
Nodes (11): addTaskComment(), cancelTask(), completeTask(), createTask(), getEmployees(), saveTaskAttachment(), updateTask(), priorityStyles (+3 more)

### Community 21 - "Community 21"
Cohesion: 0.27
Nodes (6): EmployeeRestockingPage(), RestockingPage(), RestockListProps, statusStyles, RESTOCK_STATUSES, RestockRequestWithRelations

### Community 22 - "Community 22"
Cohesion: 0.22
Nodes (7): TESTER_CONDITIONS, conditionStyles, expiryBadge(), TesterCard(), TesterCardProps, condStyles, TesterListProps

### Community 23 - "Community 23"
Cohesion: 0.17
Nodes (10): EditDamage(), EditIncident(), EditInspection(), EditRestock(), EditTask(), Notifications(), OperationsSettings(), operationsContext() (+2 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.09
Nodes (11): ADMIN_NAV_GROUPS, AdminBadgeKey, AdminNavCounts, AdminNavGroup, AdminNavIconKey, AdminNavItem, EMPTY_ADMIN_COUNTS, AdminOverviewData (+3 more)

### Community 25 - "Audit Queries and Routes"
Cohesion: 0.22
Nodes (5): isPublicInformationPath(), publicInformationLinks, BiometricLockGate(), NativeShellEnhancements(), displayFont

### Community 26 - "Community 26"
Cohesion: 0.14
Nodes (11): ShelfInspectionListProps, statusLabels, statusStyles, INSPECTION_STATUSES, getShelfInspectionPage(), damageSchema, imageUrls, incidentSchema (+3 more)

### Community 27 - "Community 27"
Cohesion: 0.25
Nodes (6): getDamageReturnList(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (20): Any, AppDelegate, SceneDelegate, Bool, Data, Error, UIScene, UISceneSession (+12 more)

### Community 31 - "Community 31"
Cohesion: 0.07
Nodes (32): DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), RestockDetail(), ShelfInspectionDetail(), addDamageComment(), approveDamageReport() (+24 more)

### Community 33 - "Community 33"
Cohesion: 0.36
Nodes (6): GET(), uploadIncidentVoice(), mediaPath(), mediaUrl(), StoreImage(), VoiceNote()

### Community 34 - "Community 34"
Cohesion: 0.21
Nodes (15): notificationPath(), Delivery, Fetcher, googleMessagingToken(), retryAfter(), sendFcm(), ReminderAdminCommand, ReminderTiming (+7 more)

### Community 39 - "Community 39"
Cohesion: 0.22
Nodes (5): ShelfInspectionDetailProps, statusStyles, addInspectionComment(), approveShelfInspection(), deleteShelfInspection()

### Community 40 - "Community 40"
Cohesion: 0.09
Nodes (21): AuditListProps, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, TemplateListProps, AuditDetailViewProps, AuditDetailPage(), Props (+13 more)

### Community 41 - "Community 41"
Cohesion: 0.33
Nodes (6): enableNativeNotifications(), postNotification(), enableEmployeePush(), NotificationCommand, NotificationReply, NotificationUserData

### Community 42 - "Community 42"
Cohesion: 0.06
Nodes (50): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+42 more)

### Community 43 - "Community 43"
Cohesion: 0.50
Nodes (7): notificationProviders(), headers, notificationRequest(), notificationAdmin(), notificationFailure(), notificationReply(), notificationUser()

### Community 46 - "Community 46"
Cohesion: 0.16
Nodes (17): isMissingSchemaError(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata, changeEmployeeRole() (+9 more)

### Community 47 - "Community 47"
Cohesion: 0.17
Nodes (13): createNotificationDispatcher(), AuthorizedDelivery, DeliveryLease, DeliveryResult, NotificationTables, runAttendanceReminders(), POST(), Metadata (+5 more)

### Community 49 - "Community 49"
Cohesion: 0.17
Nodes (10): IncidentForm(), IncidentFormProps, typeLabels, IncidentListProps, statusStyles, typeLabels, INCIDENT_PRIORITIES, INCIDENT_STATUSES (+2 more)

### Community 50 - "Community 50"
Cohesion: 0.21
Nodes (4): DamageReportCardProps, statusStyles, ShelfInspectionCardProps, statusStyles

### Community 51 - "Community 51"
Cohesion: 0.29
Nodes (3): EmployeeShelfInspectionsPage(), ShelfInspectionsPage(), ShelfInspectionWithRelations

### Community 52 - "Community 52"
Cohesion: 0.33
Nodes (4): IncidentCardProps, priorityStyles, statusStyles, typeLabels

### Community 54 - "Community 54"
Cohesion: 0.36
Nodes (4): encode(), prepareImage(), ImageUploadProps, removeDraftImage()

## Knowledge Gaps
- **150 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+145 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Checklists and Shared Uploads`, `Push Notification Infrastructure`, `Community 2`, `Management Permissions and Creation`, `Community 40`, `Community 43`, `Task Assignment and Lists`, `Tester Navigation`, `Community 46`, `Community 18`, `Community 51`, `Community 20`, `Community 21`, `Community 23`, `Community 31`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Community 23` to `Checklists and Shared Uploads`, `Community 33`, `Management Permissions and Creation`, `Restock Approval Workflow`, `Audit Execution and Templates`, `Community 39`, `Community 40`, `Form Draft Recovery`, `Community 42`, `Task Completion and Attachments`, `Audit Lists and Cards`, `Community 26`, `Community 27`, `Community 31`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Why does `Database` connect `Community 18` to `Checklists and Shared Uploads`, `Push Notification Infrastructure`, `Community 40`, `Community 42`, `Community 46`, `Community 47`, `Shelf Inspection Navigation`, `Community 23`, `Checklist and Damage Presentation`, `Community 31`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _150 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Checklists and Shared Uploads` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
- **Should `Push Notification Infrastructure` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
- **Should `Detail Actions and Transport` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._