# Graph Report - attendance-app  (2027-01-02)

## Corpus Check
- 197 files · ~76,048 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 845 nodes · 1936 edges · 61 communities (57 shown, 4 thin omitted)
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
- [[_COMMUNITY_Community 54|Community 54]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 60|Community 60]]

## God Nodes (most connected - your core abstractions)
1. `operationsContext()` - 78 edges
2. `can()` - 67 edges
3. `createClient()` - 57 edges
4. `operationError()` - 51 edges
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
- `RestockingPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/restocking/page.tsx → lib/store-ops/permissions.ts
- `IncidentsPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/incidents/page.tsx → lib/store-ops/permissions.ts

## Communities (61 total, 4 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.09
Nodes (27): enableNativeNotifications(), postNotification(), enableEmployeePush(), loadNotificationFeed(), NotificationItem, NotificationScope, NotificationSnapshot, Feed (+19 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.16
Nodes (12): computeLeaveBreakdown(), daysInYear(), isoFromUtcDay(), LEAVE_LABELS, LEAVE_TYPES, LeaveAllowance, LeaveBreakdown, LeaveDates (+4 more)

### Community 2 - "Community 2"
Cohesion: 0.18
Nodes (3): IncidentsPage(), IncidentFilters, IncidentWithRelations

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.31
Nodes (5): TesterWithRelations, EmployeeTestersPage(), TestersPage(), condStyles, TesterListProps

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.10
Nodes (20): TesterDetailPage(), DamageReportsPage(), EditTesterPage(), EmployeeIncidentsPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage() (+12 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.22
Nodes (5): ShelfInspectionCardProps, statusStyles, ShelfInspectionListProps, statusLabels, statusStyles

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.33
Nodes (5): TESTER_CONDITIONS, createTester(), updateTester(), TesterForm(), TesterFormProps

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.12
Nodes (21): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+13 more)

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.23
Nodes (8): AuditForm(), ChecklistTemplateForm(), DamageReportForm(), DamageReportFormProps, EmployeeFields(), Store, DAMAGE_TYPES, useOperationsDraft()

### Community 10 - "Community 10"
Cohesion: 0.14
Nodes (11): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, createTask(), getEmployees(), updateTask(), TaskForm(), TaskFormProps (+3 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.15
Nodes (12): DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), RestockDetail(), ShelfInspectionDetail(), ShelfInspectionDetailProps, statusStyles (+4 more)

### Community 13 - "Tester Navigation"
Cohesion: 0.32
Nodes (4): metadata, ModuleBadge, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.13
Nodes (17): RestockDetailProps, statusStyles, RestockForm(), RestockItemForm, cameraError(), CameraSession, requestCamera(), startAttendanceCamera() (+9 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.14
Nodes (18): INSPECTION_STATUSES, addDamageComment(), approveDamageReport(), archiveDamageReport(), createDamageReport(), getDamageReturnList(), rejectDamageReport(), Report (+10 more)

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (3): EmployeeDamageReportsPage(), DamageReportFilters, DamageReportWithRelations

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.10
Nodes (6): SmartScanBranchSettings, SmartScanSettingsCommand, ShelfInspectionWithRelations, TaskWithRelations, createClient(), TasksPage()

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (25): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+17 more)

### Community 19 - "Community 19"
Cohesion: 0.17
Nodes (10): Reports(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels, OperationsReport, reportRange() (+2 more)

### Community 20 - "Community 20"
Cohesion: 0.50
Nodes (4): uploadAuditImage(), uploadDamageImage(), uploadOperationsImage(), validImage()

### Community 21 - "Community 21"
Cohesion: 0.16
Nodes (16): Props, ShelfInspectionForm(), Values, addInspectionComment(), approveShelfInspection(), createShelfInspection(), createStoreSection(), deleteStoreSection() (+8 more)

### Community 22 - "Community 22"
Cohesion: 0.18
Nodes (9): IncidentForm(), IncidentFormProps, typeLabels, IncidentListProps, statusStyles, typeLabels, INCIDENT_PRIORITIES, INCIDENT_STATUSES (+1 more)

### Community 23 - "Community 23"
Cohesion: 0.17
Nodes (13): EditDamage(), EditIncident(), EditInspection(), EditRestock(), EditTask(), Notifications(), OperationsSettings(), completeAudit() (+5 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.09
Nodes (11): ADMIN_NAV_GROUPS, AdminBadgeKey, AdminNavCounts, AdminNavGroup, AdminNavIconKey, AdminNavItem, EMPTY_ADMIN_COUNTS, AdminOverviewData (+3 more)

### Community 25 - "Audit Queries and Routes"
Cohesion: 0.22
Nodes (5): isPublicInformationPath(), publicInformationLinks, BiometricLockGate(), NativeShellEnhancements(), displayFont

### Community 26 - "Community 26"
Cohesion: 0.22
Nodes (5): RestockCardProps, statusStyles, RestockListProps, statusStyles, RESTOCK_STATUSES

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (20): Any, AppDelegate, SceneDelegate, Bool, Data, Error, UIScene, UISceneSession (+12 more)

### Community 33 - "Community 33"
Cohesion: 0.20
Nodes (6): IncidentDetailProps, statusStyles, typeLabels, addIncidentComment(), assignIncident(), updateIncidentStatus()

### Community 34 - "Community 34"
Cohesion: 0.07
Nodes (47): notificationProviders(), headers, notificationRequest(), notificationPath(), createNotificationDispatcher(), Delivery, Fetcher, googleMessagingToken() (+39 more)

### Community 39 - "Community 39"
Cohesion: 0.33
Nodes (8): DatePicker(), DatePickerProps, formatMonthTitle(), formatTriggerLabel(), pad2(), parseIstDate(), toIsoDate(), WEEKDAYS

### Community 40 - "Community 40"
Cohesion: 0.15
Nodes (9): AuditListProps, AuditRunnerProps, TemplatesSectionProps, TemplateListProps, AuditDetailViewProps, deleteAuditTemplate(), runOperation(), AuditTemplateWithQuestions (+1 more)

### Community 41 - "Community 41"
Cohesion: 0.50
Nodes (4): conditionStyles, expiryBadge(), TesterCard(), TesterCardProps

### Community 42 - "Community 42"
Cohesion: 0.22
Nodes (12): operationError(), deleteTemplate(), deleteDamageImage(), deleteDamageReport(), removeDraftImage(), getNotifications(), getOperationsQueueStatus(), markAllAsRead() (+4 more)

### Community 43 - "Community 43"
Cohesion: 0.22
Nodes (3): EmployeeRestockingPage(), RestockingPage(), RestockRequestWithRelations

### Community 46 - "Community 46"
Cohesion: 0.08
Nodes (32): isMissingSchemaError(), StoreOperationsLayout(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata (+24 more)

### Community 47 - "Community 47"
Cohesion: 0.16
Nodes (11): addTaskComment(), cancelTask(), completeTask(), deleteTask(), deleteTaskAttachment(), saveTaskAttachment(), uploadTaskAttachment(), taskSchema (+3 more)

### Community 49 - "Community 49"
Cohesion: 0.24
Nodes (8): statusStyles, ChecklistTemplateFormProps, AUDIT_CATEGORIES, AUDIT_STATUSES, CHECKLIST_STATUSES, CHECKLIST_TYPES, DEFAULT_CLOSING_ITEMS, DEFAULT_OPENING_ITEMS

### Community 50 - "Community 50"
Cohesion: 0.22
Nodes (9): createIncident(), deleteIncident(), deleteIncidentImage(), saveIncident(), updateIncident(), uploadIncidentImage(), uploadIncidentVoice(), Database (+1 more)

### Community 51 - "Community 51"
Cohesion: 0.21
Nodes (7): deleteTester(), logTesterAction(), markNeedsReplacement(), updateTesterCondition(), testerSchema, conditionStyles, TesterDetailProps

### Community 52 - "Community 52"
Cohesion: 0.29
Nodes (7): AuditsPage(), AuditDetailPage(), Props, getAuditById(), getAudits(), getAuditTemplates(), AuditFilters

### Community 54 - "Community 54"
Cohesion: 0.27
Nodes (4): DamageReportListProps, statusStyles, DAMAGE_REPORT_STATUSES, createClient()

### Community 55 - "Community 55"
Cohesion: 0.42
Nodes (5): GET(), mediaPath(), mediaUrl(), StoreImage(), VoiceNote()

### Community 56 - "Community 56"
Cohesion: 0.29
Nodes (7): formatDueBadge(), priorityStyles, priorityTone, statusStyles, statusTone, TaskCard(), TaskCardProps

### Community 57 - "Community 57"
Cohesion: 0.47
Nodes (3): encode(), prepareImage(), ImageUploadProps

### Community 58 - "Community 58"
Cohesion: 0.33
Nodes (4): IncidentCardProps, priorityStyles, statusStyles, typeLabels

### Community 59 - "Community 59"
Cohesion: 0.40
Nodes (4): Metadata, OperationsTables, Table, TemplateItem

## Knowledge Gaps
- **160 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+155 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Community 2`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Community 34`, `Community 43`, `Tester Navigation`, `Community 46`, `Community 47`, `Community 16`, `Community 50`, `Community 51`, `Community 52`, `Community 23`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Community 23` to `Checklists and Shared Uploads`, `Community 34`, `Management Permissions and Creation`, `Form Draft Recovery`, `Community 42`, `Audit Lists and Cards`, `Server Form Validation`, `Community 50`, `Community 19`, `Community 20`, `Community 21`, `Community 55`?**
  _High betweenness centrality (0.074) - this node is a cross-community bridge._
- **Why does `can()` connect `Management Permissions and Creation` to `Community 33`, `Community 2`, `Detail Actions and Transport`, `Audit Execution and Templates`, `Community 10`, `Community 43`, `Community 47`, `Community 16`, `Shelf Inspection Navigation`, `Community 50`, `Community 51`, `Community 23`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _160 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Checklists and Shared Uploads` be split into smaller, more focused modules?**
  _Cohesion score 0.08961593172119488 - nodes in this community are weakly interconnected._
- **Should `Management Permissions and Creation` be split into smaller, more focused modules?**
  _Cohesion score 0.10317460317460317 - nodes in this community are weakly interconnected._
- **Should `Reports and Exports` be split into smaller, more focused modules?**
  _Cohesion score 0.08108108108108109 - nodes in this community are weakly interconnected._