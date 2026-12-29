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
const { daysInYear, leaveUsage } = compiledModule.exports;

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
