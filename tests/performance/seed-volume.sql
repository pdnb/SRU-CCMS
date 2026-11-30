-- Volume data for load testing, about several years of use by a large unit.
-- Run only against the scratch database that run.ts creates.

-- 20 departments, 600 active staff with accounts.
INSERT INTO departments (id, code, name, updated_at)
SELECT gen_random_uuid(), 'PERF_' || n, 'หน่วยงานทดสอบ ' || n, now()
FROM generate_series(1, 20) AS n;

CREATE TEMP TABLE perf_people AS
SELECT n,
       gen_random_uuid() AS user_id,
       gen_random_uuid() AS personnel_id,
       (SELECT id FROM departments WHERE code = 'PERF_' || (1 + (n - 1) % 20)) AS department_id
FROM generate_series(1, 600) AS n;

INSERT INTO users (id, username, email, updated_at)
SELECT user_id, 'perf' || n, 'perf' || n || '@sru.ac.th', now() FROM perf_people;
INSERT INTO user_profiles (id, user_id, display_name, updated_at)
SELECT gen_random_uuid(), user_id, 'บุคลากรทดสอบ ' || n, now() FROM perf_people;
-- The first person of each department heads it; the rest are staff.
INSERT INTO user_roles (user_id, role_id, scope)
SELECT user_id,
       (SELECT id FROM roles WHERE code = CASE WHEN n <= 20 THEN 'DEPARTMENT_HEAD' ELSE 'STAFF' END),
       (CASE WHEN n <= 20 THEN 'DEPARTMENT' ELSE 'SELF' END)::data_scope
FROM perf_people;
INSERT INTO personnel (id, employee_code, first_name, last_name, display_name, user_id, updated_at)
SELECT personnel_id, 'PF-' || n, 'บุคลากร', n::text, 'บุคลากรทดสอบ ' || n, user_id, now()
FROM perf_people;
INSERT INTO personnel_assignments (id, personnel_id, department_id, start_date, updated_at)
SELECT gen_random_uuid(), personnel_id, department_id, DATE '2020-01-01', now() FROM perf_people;

-- 30,000 tasks across two fiscal years, each with one assignee.
CREATE TEMP TABLE perf_tasks AS
SELECT s.i AS n, gen_random_uuid() AS id, p.personnel_id, p.department_id, p.user_id,
       CURRENT_DATE - (s.i % 600) + 30 AS due
FROM generate_series(1, 30000) AS s(i)
JOIN perf_people p ON p.n = 1 + s.i % 600;

INSERT INTO tasks (id, task_no, title, department_id, approval_workflow_id, status, progress,
                   due_date, completed_at, completed_by_id, created_by_id, created_at, updated_at)
SELECT t.id, 'PERF-T-' || t.n, 'งานทดสอบประสิทธิภาพ ' || t.n, t.department_id,
       (SELECT id FROM approval_workflows LIMIT 1),
       (CASE WHEN t.n % 3 = 0 THEN 'COMPLETED' ELSE 'IN_PROGRESS' END)::task_status,
       CASE WHEN t.n % 3 = 0 THEN 100 ELSE 40 END,
       t.due,
       CASE WHEN t.n % 3 = 0 THEN (t.due::timestamp - INTERVAL '1 day') AT TIME ZONE 'UTC' END,
       CASE WHEN t.n % 3 = 0 THEN t.user_id END,
       t.user_id, now() - (t.n % 600) * INTERVAL '1 day', now()
FROM perf_tasks t;
INSERT INTO task_assignees (id, task_id, personnel_id, is_primary, assigned_by_id)
SELECT gen_random_uuid(), id, personnel_id, true, user_id FROM perf_tasks;

-- 30,000 tickets.
INSERT INTO ticket_categories (id, code, name, department_id, updated_at)
SELECT gen_random_uuid(), 'PERF', 'หมวดทดสอบ', id, now() FROM departments WHERE code = 'PERF_1';

INSERT INTO tickets (id, ticket_no, title, description, category_id, department_id, requester_id,
                     status, created_at, resolution_due_at, updated_at)
SELECT gen_random_uuid(), 'PERF-K-' || s.i, 'เรื่องทดสอบประสิทธิภาพ ' || s.i, 'รายละเอียด',
       (SELECT id FROM ticket_categories WHERE code = 'PERF'),
       p.department_id, p.user_id, 'NEW',
       now() - (s.i % 600) * INTERVAL '1 day',
       now() - (s.i % 600) * INTERVAL '1 day' + INTERVAL '3 days',
       now()
FROM generate_series(1, 30000) AS s(i)
JOIN perf_people p ON p.n = 1 + s.i % 600;

-- 300,000 audit rows and 150,000 notifications (2,000 of them the administrator's).
INSERT INTO audit_logs (id, action, entity_type, created_at)
SELECT gen_random_uuid(), 'perf.event', 'task', now() - (n % 600) * INTERVAL '1 day'
FROM generate_series(1, 300000) AS n;

INSERT INTO notifications (id, user_id, type, category, title, body, link_path, entity_type,
                           entity_id, read_at, created_at)
SELECT gen_random_uuid(),
       CASE WHEN s.i <= 2000 THEN (SELECT id FROM users WHERE username = 'perfadmin') ELSE p.user_id END,
       'TASK_ASSIGNED', 'TASK', 'คุณได้รับมอบหมายงาน', 'PERF ' || s.i, '/work/tasks', 'task',
       gen_random_uuid(),
       CASE WHEN s.i % 4 = 0 THEN NULL ELSE now() END,
       now() - (s.i % 80) * INTERVAL '1 day'
FROM generate_series(1, 150000) AS s(i)
JOIN perf_people p ON p.n = 1 + s.i % 600;

ANALYZE;
