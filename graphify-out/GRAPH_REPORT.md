# Graph Report - attendance-app  (2026-12-29)

## Corpus Check
- 196 files · ~73,045 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 826 nodes · 1908 edges · 45 communities (42 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5dbdf6bb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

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
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Checklist and Damage Presentation|Checklist and Damage Presentation]]
- [[_COMMUNITY_Audit Queries and Routes|Audit Queries and Routes]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 49|Community 49]]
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
- `sendAdminTestPush()` --calls--> `runOperationsWorker()`  [INFERRED]
  app/actions/store-ops/notifications.ts → lib/store-ops/worker.ts
- `updateTesterCondition()` --calls--> `can()`  [EXTRACTED]
  app/actions/store-ops/testers.ts → lib/store-ops/permissions.ts
- `TestersPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/page.tsx → lib/store-ops/permissions.ts
- `TesterDetailPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/testers/[id]/page.tsx → lib/store-ops/permissions.ts
- `RestockingPage()` --calls--> `can()`  [EXTRACTED]
  app/(dashboard)/admin/store-operations/restocking/page.tsx → lib/store-ops/permissions.ts

## Communities (45 total, 3 thin omitted)

### Community 0 - "Checklists and Shared Uploads"
Cohesion: 0.20
Nodes (12): IncidentForm(), IncidentFormProps, typeLabels, INCIDENT_TYPES, addIncidentComment(), assignIncident(), createIncident(), saveIncident() (+4 more)

### Community 1 - "Push Notification Infrastructure"
Cohesion: 0.22
Nodes (8): daysInYear(), LEAVE_LABELS, LEAVE_TYPES, LeaveAllowance, LeaveDates, LeaveType, utcDay(), LeaveTables

### Community 2 - "Community 2"
Cohesion: 0.18
Nodes (4): EmployeeIncidentsPage(), IncidentsPage(), IncidentFilters, IncidentWithRelations

### Community 3 - "Detail Actions and Transport"
Cohesion: 0.22
Nodes (4): TesterDetailPage(), TesterWithRelations, EmployeeTestersPage(), TestersPage()

### Community 4 - "Management Permissions and Creation"
Cohesion: 0.10
Nodes (21): EditTesterPage(), EmployeeNewDamageReportPage(), EmployeeNewIncidentPage(), EmployeeNewRestockRequestPage(), EmployeeNewShelfInspectionPage(), NewDamageReportPage(), NewIncidentPage(), NewRestockRequestPage() (+13 more)

### Community 5 - "Restock Approval Workflow"
Cohesion: 0.08
Nodes (26): ShelfInspectionCardProps, statusStyles, ShelfInspectionDetailProps, statusStyles, Props, ShelfInspectionForm(), Values, ShelfInspectionListProps (+18 more)

### Community 6 - "Audit Execution and Templates"
Cohesion: 0.50
Nodes (4): conditionStyles, expiryBadge(), TesterCard(), TesterCardProps

### Community 7 - "Reports and Exports"
Cohesion: 0.08
Nodes (29): buildEmployeeMonthReport(), ConsolidatedAttendanceRow, ConsolidatedEmployee, ConsolidatedLeaveRow, ConsolidatedShiftRow, ConsolidatedStore, DailyReportRow, DayStatus (+21 more)

### Community 8 - "Form Draft Recovery"
Cohesion: 0.40
Nodes (3): priorityStyles, statusStyles, TaskCardProps

### Community 9 - "Task Completion and Attachments"
Cohesion: 0.23
Nodes (8): AuditForm(), ChecklistTemplateForm(), EmployeeFields(), Store, createAuditTemplate(), AUDIT_CATEGORIES, useOperationsDraft(), TaskForm()

### Community 10 - "Community 10"
Cohesion: 0.15
Nodes (11): TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES, damageSchema, imageUrls, incidentSchema, optionalText, taskSchema (+3 more)

### Community 11 - "Incident Lists and Filters"
Cohesion: 0.23
Nodes (9): AccountRequestsPage(), metadata, supportEmailHref(), metadata, PrivacyPage(), metadata, SupportPage(), metadata (+1 more)

### Community 12 - "Task Assignment and Lists"
Cohesion: 0.13
Nodes (20): DamageReportDetail(), IncidentDetail(), RestockDetail(), ShelfInspectionDetail(), canDelete(), canManageApprovals(), createTester(), deleteTester() (+12 more)

### Community 13 - "Tester Navigation"
Cohesion: 0.32
Nodes (4): metadata, ModuleBadge, EmployeeOperationPath, employeeOperationsModules

### Community 14 - "Audit Lists and Cards"
Cohesion: 0.13
Nodes (18): RestockDetailProps, statusStyles, RestockForm(), RestockItemForm, cameraError(), CameraSession, requestCamera(), startAttendanceCamera() (+10 more)

### Community 15 - "Server Form Validation"
Cohesion: 0.22
Nodes (9): ChecklistTemplateFormProps, DamageReportListProps, statusStyles, CHECKLIST_STATUSES, CHECKLIST_TYPES, DAMAGE_REPORT_STATUSES, DAMAGE_TYPES, DEFAULT_CLOSING_ITEMS (+1 more)

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (4): DamageReportsPage(), EmployeeDamageReportsPage(), DamageReportFilters, DamageReportWithRelations

### Community 17 - "Shelf Inspection Navigation"
Cohesion: 0.09
Nodes (6): EmployeeRestockingPage(), RestockingPage(), SmartScanBranchSettings, SmartScanSettingsCommand, RestockRequestWithRelations, createClient()

### Community 18 - "Community 18"
Cohesion: 0.13
Nodes (25): Audit, AuditAnswer, AuditQuestion, AuditTemplate, Incident, IncidentComment, IncidentImage, InspectionComment (+17 more)

### Community 20 - "Community 20"
Cohesion: 0.14
Nodes (11): addTaskComment(), cancelTask(), completeTask(), deleteTask(), deleteTaskAttachment(), saveTaskAttachment(), uploadTaskAttachment(), TaskWithRelations (+3 more)

### Community 22 - "Community 22"
Cohesion: 0.13
Nodes (9): RestockCardProps, statusStyles, RestockListProps, statusStyles, RESTOCK_STATUSES, TESTER_CONDITIONS, createClient(), condStyles (+1 more)

### Community 23 - "Community 23"
Cohesion: 0.05
Nodes (48): HistoryItem, Checklist, ChecklistItem, ChecklistType, DailyChecklistView(), DailyChecklistViewProps, formatIstTime(), Template (+40 more)

### Community 24 - "Checklist and Damage Presentation"
Cohesion: 0.09
Nodes (11): ADMIN_NAV_GROUPS, AdminBadgeKey, AdminNavCounts, AdminNavGroup, AdminNavIconKey, AdminNavItem, EMPTY_ADMIN_COUNTS, AdminOverviewData (+3 more)

### Community 25 - "Audit Queries and Routes"
Cohesion: 0.22
Nodes (5): isPublicInformationPath(), publicInformationLinks, BiometricLockGate(), NativeShellEnhancements(), displayFont

### Community 29 - "Community 29"
Cohesion: 0.08
Nodes (20): Any, AppDelegate, SceneDelegate, Bool, Data, Error, UIScene, UISceneSession (+12 more)

### Community 31 - "Community 31"
Cohesion: 0.10
Nodes (23): DamageReportDetailProps, statusStyles, DamageReportForm(), DamageReportFormProps, addDamageComment(), approveDamageReport(), archiveDamageReport(), createDamageReport() (+15 more)

### Community 33 - "Community 33"
Cohesion: 0.23
Nodes (6): IncidentDetailProps, statusStyles, typeLabels, mediaUrl(), StoreImage(), VoiceNote()

### Community 34 - "Community 34"
Cohesion: 0.06
Nodes (54): enableNativeNotifications(), postNotification(), notificationProviders(), enableEmployeePush(), headers, notificationRequest(), notificationPath(), createNotificationDispatcher() (+46 more)

### Community 40 - "Community 40"
Cohesion: 0.07
Nodes (25): AuditCardProps, statusStyles, AuditListProps, statusStyles, AuditRunnerProps, AuditsPage(), TemplatesSectionProps, TemplateListProps (+17 more)

### Community 42 - "Community 42"
Cohesion: 0.09
Nodes (30): loadNotificationFeed(), NotificationItem, NotificationScope, NotificationSnapshot, Feed, NotificationPanelProps, scopeOptions, StandaloneNotificationPanel() (+22 more)

### Community 46 - "Community 46"
Cohesion: 0.08
Nodes (32): isMissingSchemaError(), StoreOperationsLayout(), branchSchema, deleteBranch(), revalidateBranchConsumers(), saveBranch(), BranchesContent(), metadata (+24 more)

### Community 49 - "Community 49"
Cohesion: 0.15
Nodes (9): IncidentCardProps, priorityStyles, statusStyles, typeLabels, IncidentListProps, statusStyles, typeLabels, INCIDENT_PRIORITIES (+1 more)

## Knowledge Gaps
- **154 isolated node(s):** `displayFont`, `metadata`, `metadata`, `metadata`, `metadata` (+149 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `Shelf Inspection Navigation` to `Checklists and Shared Uploads`, `Community 2`, `Detail Actions and Transport`, `Management Permissions and Creation`, `Community 34`, `Community 40`, `Task Assignment and Lists`, `Tester Navigation`, `Community 46`, `Community 16`, `Community 20`, `Community 23`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Why does `operationsContext()` connect `Community 23` to `Checklists and Shared Uploads`, `Management Permissions and Creation`, `Restock Approval Workflow`, `Community 40`, `Task Completion and Attachments`, `Community 42`, `Audit Lists and Cards`, `Community 31`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Why does `Database` connect `Community 18` to `Checklists and Shared Uploads`, `Community 34`, `Community 40`, `Community 42`, `Community 46`, `Shelf Inspection Navigation`, `Community 22`, `Community 23`, `Checklist and Damage Presentation`, `Community 31`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._
- **What connects `displayFont`, `metadata`, `metadata` to the rest of the system?**
  _154 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Management Permissions and Creation` be split into smaller, more focused modules?**
  _Cohesion score 0.1006006006006006 - nodes in this community are weakly interconnected._
- **Should `Restock Approval Workflow` be split into smaller, more focused modules?**
  _Cohesion score 0.07965860597439545 - nodes in this community are weakly interconnected._
- **Should `Reports and Exports` be split into smaller, more focused modules?**
  _Cohesion score 0.08108108108108109 - nodes in this community are weakly interconnected._