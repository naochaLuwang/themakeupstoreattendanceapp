"""Exercise yearly balances against disposable PostgreSQL and fictional staff."""
import sys
sys.dont_write_bytecode = True

from attendance_fixture import ADMIN, EMP, MANAGER, OTHER
from store_ops_fixture import database

MIGRATION = '20261229120000_annual_leave_allowances.sql'

with database([MIGRATION]) as sql:
    for year, days in ((2026, 3), (2027, 1)):
        sql(f"INSERT INTO annual_leave_allowances(employee_id,year,leave_type,days,created_by) "
            f"VALUES('{EMP}',{year},'paid',{days},'{ADMIN}')", actor=ADMIN)

    sql(f"INSERT INTO leave_requests(employee_id,start_date,end_date,status,leave_type) "
        f"VALUES('{EMP}','2026-12-30','2027-01-01','pending','paid')", actor=EMP)
    sql(f"UPDATE leave_requests SET status='approved' WHERE employee_id='{EMP}'", actor=MANAGER)

    assert sql(f"SELECT days FROM annual_leave_allowances WHERE employee_id='{EMP}' AND year=2027", actor=EMP) == '1'
    sql(f"UPDATE annual_leave_allowances SET days=1 WHERE employee_id='{EMP}' AND year=2026", actor=ADMIN,
        error='cannot be less than 2 approved calendar days')
    sql(f"UPDATE annual_leave_allowances SET days=10 WHERE employee_id='{EMP}' AND year=2026", actor=EMP)
    assert sql(f"SELECT days FROM annual_leave_allowances WHERE employee_id='{EMP}' AND year=2026", actor=ADMIN) == '3'

    sql(f"INSERT INTO leave_requests(employee_id,start_date,end_date,status,leave_type) "
        f"VALUES('{EMP}','2027-01-02','2027-01-02','pending','paid')", actor=EMP)
    sql(f"UPDATE leave_requests SET status='approved' WHERE employee_id='{EMP}' AND start_date='2027-01-02'",
        actor=MANAGER, error='Only 0 paid leave days remain for 2027')

    sql(f"INSERT INTO leave_requests(employee_id,start_date,end_date,status,leave_type) "
        f"VALUES('{OTHER}','2026-12-30','2026-12-30','approved','paid')", actor=MANAGER,
        error='Manager access required')
    sql(f"INSERT INTO leave_requests(employee_id,start_date,end_date,status,leave_type) "
        f"VALUES('{EMP}','2026-12-29','2026-12-29','approved','paid')", actor=EMP,
        error='Manager access required')

    # A pre-migration approved request had no type; simulate that historical row.
    sql("ALTER TABLE leave_requests DISABLE TRIGGER guard_leave_approval")
    sql(f"INSERT INTO leave_requests(employee_id,start_date,end_date,status) "
        f"VALUES('{EMP}','2026-12-28','2026-12-28','approved')")
    sql("ALTER TABLE leave_requests ENABLE TRIGGER guard_leave_approval")
    sql(f"UPDATE leave_requests SET leave_type='paid' WHERE employee_id='{EMP}' AND start_date='2026-12-28'", actor=MANAGER)
    assert sql(f"SELECT count(*) FROM leave_requests WHERE employee_id='{EMP}' AND status='approved' AND leave_type='paid'") == '2'
    print('Annual split, approval limits, admin assignment, manager scope, and legacy classification passed.')
