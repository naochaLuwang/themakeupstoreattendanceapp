import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('lib/leave/allowances.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const compiledModule = { exports: {} };
vm.runInNewContext(`(function(module,exports){${compiled}\n})(compiledModule,compiledModule.exports)`, { compiledModule, Date });
const { daysInYear, leaveUsage, buildRosterIndex, computeLeaveBreakdown } = compiledModule.exports;

test('calendar days split at December 31 without carryover', () => {
    assert.equal(daysInYear('2026-12-30', '2027-01-02', 2026), 2);
    assert.equal(daysInYear('2026-12-30', '2027-01-02', 2027), 2);
    assert.equal(daysInYear('2026-12-30', '2027-01-02', 2028), 0);
});

test('leap day and weekends count, while pending leave does not reduce approved balance', () => {
    const rows = [
        { start_date: '2028-02-28', end_date: '2028-03-02', leave_type: 'paid', status: 'approved' },
        { start_date: '2028-03-04', end_date: '2028-03-05', leave_type: 'paid', status: 'pending' },
        { start_date: '2028-03-04', end_date: '2028-03-05', leave_type: 'medical', status: 'approved' },
    ];
    assert.equal(leaveUsage(rows, 2028, 'paid').approved, 4);
    assert.equal(leaveUsage(rows, 2028, 'paid').pending, 2);
    assert.equal(leaveUsage(rows, 2028, 'medical').approved, 2);
});

test('week off inside a published roster month is excluded from leave deduction', () => {
    const roster = buildRosterIndex([
        '2026-12-12T10:00:00Z',
        '2026-12-13T10:00:00Z',
        '2026-12-14T10:00:00Z',
        '2026-12-15T10:00:00Z',
        // 2026-12-16 is a week off (no shift row)
        '2026-12-17T10:00:00Z',
        '2026-12-18T10:00:00Z',
    ]);
    const breakdown = computeLeaveBreakdown('2026-12-12', '2026-12-18', roster);
    assert.equal(breakdown.calendarDays, 7);
    assert.equal(breakdown.leaveDays, 6);
    assert.deepEqual([...breakdown.weekOffDates], ['2026-12-16']);
    assert.equal(breakdown.hasUnpublishedMonth, false);

    const rows = [
        { start_date: '2026-12-12', end_date: '2026-12-18', leave_type: 'paid', status: 'approved' },
    ];
    assert.equal(leaveUsage(rows, 2026, 'paid', roster).approved, 6);
});

test('unpublished future month falls back to calendar days', () => {
    const roster = buildRosterIndex(['2026-12-12T10:00:00Z']);
    const breakdown = computeLeaveBreakdown('2027-01-10', '2027-01-12', roster);
    assert.equal(breakdown.calendarDays, 3);
    assert.equal(breakdown.leaveDays, 3);
    assert.deepEqual([...breakdown.weekOffDates], []);
    assert.equal(breakdown.hasUnpublishedMonth, true);
});
