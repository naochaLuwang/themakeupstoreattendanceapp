# Graph Report - attendance-app  (2026-12-29)

## Corpus Check
- 197 files · ~74,267 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 840 nodes · 1927 edges · 54 communities (52 shown, 2 thin omitted)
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
- `updateTesterCondition()` --calls--> `can()`  [EXTRACTED]
  app/actions/store-ops/testers.ts → lib/store-ops/permissions.ts
- `TasksPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/tasks/page.tsx → lib/store-ops/permissions.ts
- `TestersPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/page.tsx → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts
- `RestockingPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/restocking/page.tsx → lib/store-ops/permissions.ts

## Communities (54 total, 2 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.20
Nodes (10): loadNotificationFeed(), NotificationItem, NotificationScope, NotificationSnapshot, Feed, NotificationPanelProps, scopeOptions, StandaloneNotificationPanel() (+2 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.16
Nodes (12): computeLeaveBreakdown(), daysInYear(), isoFromUtcDay(), LEAVE_LABELS, LEAVE_TYPES, LeaveAllowance, LeaveBreakdown, LeaveDates (+4 more)

### Community 2 - "Community 2"
Cohesion: 0.18
Nodes (3): IncidentsPage(), IncidentFilters, IncidentWithRelations

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.22
Nodes (4): TesterDetailPage(), TesterWithRelations, EmployeeTestersPage(), TestersPage()

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.13
Nodes (16): DamageReportsPage(), EditTesterPage(), EmployeeIncidentsPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage(), NewDamageReportPage() (+8 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.38
Nodes (5): Props, ShelfInspectionForm(), Values, useFormDraft(), shelfSchema

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.22
Nodes (7): TESTER_CONDITIONS, conditionStyles, expiryBadge(), TesterCard(), TesterCardProps, condStyles, TesterListProps

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.40
Nodes (3): priorityStyles, statusStyles, TaskCardProps

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.15
Nodes (13): AuditForm(), ChecklistTemplateForm(), DamageReportForm(), DamageReportFormProps, EmployeeFields(), Store, AUDIT_CATEGORIES, DAMAGE_TYPES (+5 more)

### Community 10 - "Community 10"
Cohesion: 0.15
Nodes (11): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, damageSchema, imageUrls, incidentSchema, optionalText, taskSchema (+3 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.08
Nodes (23): TemplateListProps, DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), RestockDetail(), RestockDetailProps, statusStyles (+15 more)

### Community 13 - "Tester Navigation"
Cohesion: 0.32
Nodes (4): metadata, ModuleBadge, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.16
Nodes (15): RestockForm(), RestockItemForm, cameraError(), CameraSession, requestCamera(), startAttendanceCamera(), approveRestockRequest(), completeRestockRequest() (+7 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.22
Nodes (5): DamageReportCardProps, statusStyles, DamageReportListProps, statusStyles, DAMAGE_REPORT_STATUSES

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (3): EmployeeDamageReportsPage(), DamageReportFilters, DamageReportWithRelations

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.12
Nodes (5): SmartScanBranchSettings, SmartScanSettingsCommand, TaskWithRelations, createClient(), TasksPage()

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (26): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+18 more)

### Community 19 - "Community 19"
Cohesion: 0.17
Nodes (10): Reports(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels, OperationsReport, reportRange() (+2 more)

### Community 20 - "Community 20"
Cohesion: 0.13
Nodes (15): addTaskComment(), cancelTask(), completeTask(), createTask(), deleteTask(), deleteTaskAttachment(), getEmployees(), saveTaskAttachment() (+7 more)

### Community 21 - "Community 21"
Cohesion: 0.26
Nodes (11): notificationProviders(), headers, notificationRequest(), notificationAdmin(), notificationFailure(), notificationReply(), notificationUser(), NotificationAdminData (+3 more)

### Community 22 - "Community 22"
Cohesion: 0.20
Nodes (6): ShelfInspectionCardProps, statusStyles, ShelfInspectionListProps, statusLabels, statusStyles, INSPECTION_STATUSES

### Community 23 - "Community 23"
Cohesion: 0.05
Nodes (75): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+67 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.09
Nodes (11): ADMIN_NAV_GROUPS, AdminBadgeKey, AdminNavCounts, AdminNavGroup, AdminNavIconKey, AdminNavItem, EMPTY_ADMIN_COUNTS, AdminOverviewData (+3 more)

### Community 25 - "Audit Queries and Routes"
Cohesion: 0.22
Nodes (5): isPublicInformationPath(), publicInformationLinks, BiometricLockGate(), NativeShellEnhancements(), displayFont

### Community 26 - "Community 26"
Cohesion: 0.18
Nodes (6): RestockCardProps, statusStyles, RestockListProps, statusStyles, RESTOCK_STATUSES, createClient()

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (20): Any, AppDelegate, SceneDelegate, Bool, Data, Error, UIScene, UISceneSession (+12 more)

### Community 31 - "Community 31"
Cohesion: 0.15
Nodes (12): defaultPreferences, defaultReminderTiming, DeliveryLease, DeviceRegistration, Metadata, NotificationDevice, OperationsQueueStatus, ReminderKind (+4 more)

### Community 33 - "Community 33"
Cohesion: 0.10
Nodes (22): IncidentDetailProps, statusStyles, typeLabels, IncidentForm(), IncidentFormProps, typeLabels, GET(), encode() (+14 more)

### Community 34 - "Community 34"
Cohesion: 0.20
Nodes (13): notificationPath(), createNotificationDispatcher(), Delivery, Fetcher, retryAfter(), sendFcm(), AuthorizedDelivery, DeliveryResult (+5 more)

### Community 39 - "Community 39"
Cohesion: 0.33
Nodes (8): DatePicker(), DatePickerProps, formatMonthTitle(), formatTriggerLabel(), pad2(), parseIstDate(), toIsoDate(), WEEKDAYS

### Community 40 - "Community 40"
Cohesion: 0.09
Nodes (18): AuditCardProps, statusStyles, AuditListProps, statusStyles, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, AuditDetailViewProps (+10 more)

### Community 41 - "Community 41"
Cohesion: 0.33
Nodes (6): enableNativeNotifications(), postNotification(), enableEmployeePush(), NotificationCommand, NotificationReply, NotificationUserData

### Community 42 - "Community 42"
Cohesion: 0.18
Nodes (13): InitialPreference, normalizePreference(), OperationsNotificationPreferences(), Preferences, time(), AttendanceAlertMode, OperationsNotificationPreference, defaultOperationsPreference (+5 more)

### Community 43 - "Community 43"
Cohesion: 0.22
Nodes (3): EmployeeRestockingPage(), RestockingPage(), RestockRequestWithRelations

### Community 46 - "Community 46"
Cohesion: 0.08
Nodes (32): isMissingSchemaError(), StoreOperationsLayout(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata (+24 more)

### Community 47 - "Community 47"
Cohesion: 0.22
Nodes (3): EmployeeShelfInspectionsPage(), ShelfInspectionsPage(), ShelfInspectionWithRelations

### Community 49 - "Community 49"
Cohesion: 0.17
Nodes (12): ChecklistTemplateFormProps, IncidentListProps, statusStyles, typeLabels, CHECKLIST_STATUSES, CHECKLIST_TYPES, DEFAULT_CLOSING_ITEMS, DEFAULT_OPENING_ITEMS (+4 more)

### Community 50 - "Community 50"
Cohesion: 0.47
Nodes (8): googleMessagingToken(), boolean(), integer(), notificationCommand(), notificationObject(), reminderAdminCommand(), reminderPreferences(), reminderTiming()

### Community 51 - "Community 51"
Cohesion: 0.29
Nodes (6): NotificationTables, Metadata, OperationsTables, Table, TemplateItem, Json

### Community 52 - "Community 52"
Cohesion: 0.33
Nodes (4): IncidentCardProps, priorityStyles, statusStyles, typeLabels

## Knowledge Gaps
- **158 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+153 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Community 33`, `Community 2`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Community 40`, `Community 43`, `Task Assignment and Lists`, `Tester Navigation`, `Community 46`, `Community 47`, `Community 16`, `Community 20`, `Community 21`, `Community 23`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Community 23` to `Community 33`, `Community 34`, `Management Permissions and Creation`, `Community 42`, `Audit Lists and Cards`, `Community 19`?**
  _High betweenness centrality (0.074) - this node is a cross-community bridge._
- **Why does `Database` connect `Community 18` to `Checklists and Shared Uploads`, `Community 33`, `Community 34`, `Community 46`, `Shelf Inspection Navigation`, `Community 51`, `Community 23`, `Checklist and Damage Presentation`, `Community 26`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _158 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Management Permissions and Creation` be split into smaller, more focused modules?**
  _Cohesion score 0.12643678160919541 - nodes in this community are weakly interconnected._
- **Should `Reports and Exports` be split into smaller, more focused modules?**
  _Cohesion score 0.08108108108108109 - nodes in this community are weakly interconnected._
- **Should `Task Assignment and Lists` be split into smaller, more focused modules?**
  _Cohesion score 0.0753045404208195 - nodes in this community are weakly interconnected._