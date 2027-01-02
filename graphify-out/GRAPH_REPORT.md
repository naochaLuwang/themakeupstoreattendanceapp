# Graph Report - attendance-app  (2027-01-02)

## Corpus Check
- 198 files · ~77,025 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 853 nodes · 1947 edges · 57 communities (50 shown, 7 thin omitted)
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
- [[_COMMUNITY_Community 56|Community 56]]

## God Nodes (most connected - your core abstractions)
1. `operationsContext()` - 78 edges
2. `can()` - 67 edges
3. `createClient()` - 57 edges
4. `operationError()` - 51 edges
5. `removeOperationsImages()` - 20 edges
6. `createClient()` - 20 edges
7. `getStaffAccess` - 18 edges
8. `useOperationsDraft()` - 17 edges
9. `uploadOperationsImage()` - 16 edges
10. `canDelete()` - 15 edges

## Surprising Connections (you probably didn't know these)
- `sendAdminTestPush()` --calls--> `runOperationsWorker()`  [INFERRED]
  app/actions/store-ops/notifications.ts → lib/store-ops/worker.ts
- `updateTesterCondition()` --calls--> `can()`  [EXTRACTED]
  app/actions/store-ops/testers.ts → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts
- `RestockingPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/restocking/page.tsx → lib/store-ops/permissions.ts
- `DamageReportsPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/damage-reports/page.tsx → lib/store-ops/permissions.ts

## Communities (57 total, 7 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.12
Nodes (20): InitialPreference, normalizePreference(), OperationsNotificationPreferences(), Preferences, time(), AttendanceAlertMode, OperationsNotificationPreference, defaultOperationsPreference (+12 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.16
Nodes (12): computeLeaveBreakdown(), daysInYear(), isoFromUtcDay(), LEAVE_LABELS, LEAVE_TYPES, LeaveAllowance, LeaveBreakdown, LeaveDates (+4 more)

### Community 2 - "Community 2"
Cohesion: 0.18
Nodes (4): EmployeeIncidentsPage(), IncidentsPage(), IncidentFilters, IncidentWithRelations

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.15
Nodes (21): completeAudit(), createAuditTemplate(), deleteAudit(), startAudit(), uploadAuditImage(), operationError(), uploadDamageImage(), uploadIncidentVoice() (+13 more)

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.10
Nodes (22): EditTesterPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage(), NewDamageReportPage(), NewIncidentPage(), NewRestockRequestPage() (+14 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.13
Nodes (14): Props, ShelfInspectionForm(), Values, ShelfInspectionListProps, statusLabels, statusStyles, INSPECTION_STATUSES, useFormDraft() (+6 more)

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.19
Nodes (10): EditDamage(), EditIncident(), EditInspection(), EditRestock(), EditTask(), Notifications(), OperationsSettings(), submitAuditAnswer() (+2 more)

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.11
Nodes (22): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+14 more)

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.18
Nodes (11): AuditForm(), ChecklistTemplateForm(), EmployeeFields(), Store, RestockForm(), RestockItemForm, AUDIT_CATEGORIES, TESTER_CONDITIONS (+3 more)

### Community 10 - "Community 10"
Cohesion: 0.18
Nodes (15): addDamageComment(), approveDamageReport(), archiveDamageReport(), createDamageReport(), deleteDamageImage(), deleteDamageReport(), getDamageReturnList(), rejectDamageReport() (+7 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.16
Nodes (9): TesterDetailPage(), deleteTester(), logTesterAction(), markNeedsReplacement(), updateTesterCondition(), TesterWithRelations, testerSchema, conditionStyles (+1 more)

### Community 13 - "Tester Navigation"
Cohesion: 0.32
Nodes (4): metadata, ModuleBadge, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.14
Nodes (15): RestockDetailProps, statusStyles, cameraError(), CameraSession, requestCamera(), startAttendanceCamera(), approveRestockRequest(), completeRestockRequest() (+7 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.18
Nodes (8): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, TaskForm(), TaskFormProps, priorityTableStyles, statusStyles, TaskListProps

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (4): DamageReportsPage(), EmployeeDamageReportsPage(), DamageReportFilters, DamageReportWithRelations

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.08
Nodes (9): EmployeeRestockingPage(), RestockingPage(), EmployeeShelfInspectionsPage(), ShelfInspectionsPage(), SmartScanBranchSettings, SmartScanSettingsCommand, RestockRequestWithRelations, ShelfInspectionWithRelations (+1 more)

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (26): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+18 more)

### Community 19 - "Community 19"
Cohesion: 0.17
Nodes (10): Reports(), csvText(), downloadCsv(), ExportCell, Charts, metricLabels, OperationsReport, reportRange() (+2 more)

### Community 20 - "Community 20"
Cohesion: 0.22
Nodes (10): DamageReportDetail(), DamageReportDetailProps, statusStyles, IncidentDetail(), RestockDetail(), ShelfInspectionDetail(), canDelete(), canManageApprovals() (+2 more)

### Community 21 - "Community 21"
Cohesion: 0.22
Nodes (8): IncidentDetailProps, statusStyles, typeLabels, addIncidentComment(), assignIncident(), deleteIncident(), deleteIncidentImage(), updateIncidentStatus()

### Community 22 - "Community 22"
Cohesion: 0.19
Nodes (11): ChecklistTemplateFormProps, IncidentListProps, statusStyles, typeLabels, CHECKLIST_STATUSES, CHECKLIST_TYPES, DEFAULT_CLOSING_ITEMS, DEFAULT_OPENING_ITEMS (+3 more)

### Community 23 - "Community 23"
Cohesion: 0.42
Nodes (5): GET(), mediaPath(), mediaUrl(), StoreImage(), VoiceNote()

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

### Community 31 - "Community 31"
Cohesion: 0.29
Nodes (7): IncidentForm(), IncidentFormProps, typeLabels, createIncident(), saveIncident(), updateIncident(), uploadIncidentImage()

### Community 33 - "Community 33"
Cohesion: 0.33
Nodes (4): IncidentCardProps, priorityStyles, statusStyles, typeLabels

### Community 34 - "Community 34"
Cohesion: 0.06
Nodes (53): enableNativeNotifications(), postNotification(), notificationProviders(), enableEmployeePush(), headers, notificationRequest(), notificationPath(), createNotificationDispatcher() (+45 more)

### Community 39 - "Community 39"
Cohesion: 0.33
Nodes (8): DatePicker(), DatePickerProps, formatMonthTitle(), formatTriggerLabel(), pad2(), parseIstDate(), toIsoDate(), WEEKDAYS

### Community 40 - "Community 40"
Cohesion: 0.06
Nodes (29): AuditListProps, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, TemplateListProps, AuditDetailViewProps, AuditDetailPage(), Props (+21 more)

### Community 41 - "Community 41"
Cohesion: 0.50
Nodes (4): conditionStyles, expiryBadge(), TesterCard(), TesterCardProps

### Community 46 - "Community 46"
Cohesion: 0.07
Nodes (36): isMissingSchemaError(), StoreOperationsLayout(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata (+28 more)

### Community 47 - "Community 47"
Cohesion: 0.12
Nodes (13): addTaskComment(), cancelTask(), completeTask(), deleteTask(), deleteTaskAttachment(), getEmployees(), saveTaskAttachment(), updateTask() (+5 more)

### Community 49 - "Community 49"
Cohesion: 0.22
Nodes (6): DamageReportForm(), DamageReportFormProps, DamageReportListProps, statusStyles, DAMAGE_REPORT_STATUSES, DAMAGE_TYPES

### Community 54 - "Community 54"
Cohesion: 0.21
Nodes (5): statusStyles, AUDIT_STATUSES, createClient(), condStyles, TesterListProps

### Community 56 - "Community 56"
Cohesion: 0.29
Nodes (7): formatDueBadge(), priorityStyles, priorityTone, statusStyles, statusTone, TaskCard(), TaskCardProps

## Knowledge Gaps
- **162 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+157 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Community 2`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Community 34`, `Audit Execution and Templates`, `Community 40`, `Task Assignment and Lists`, `Tester Navigation`, `Community 46`, `Community 47`, `Community 16`, `Community 21`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Audit Execution and Templates` to `Checklists and Shared Uploads`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Form Draft Recovery`, `Community 10`, `Community 43`, `Audit Lists and Cards`, `Community 19`, `Community 21`, `Community 23`, `Community 31`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **Why does `Database` connect `Community 18` to `Community 34`, `Detail Actions and Transport`, `Community 40`, `Community 10`, `Community 43`, `Community 46`, `Shelf Inspection Navigation`, `Community 21`, `Community 54`, `Checklist and Damage Presentation`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _162 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Checklists and Shared Uploads` be split into smaller, more focused modules?**
  _Cohesion score 0.12333333333333334 - nodes in this community are weakly interconnected._
- **Should `Management Permissions and Creation` be split into smaller, more focused modules?**
  _Cohesion score 0.0990990990990991 - nodes in this community are weakly interconnected._
- **Should `Restock Approval Workflow` be split into smaller, more focused modules?**
  _Cohesion score 0.13071895424836602 - nodes in this community are weakly interconnected._