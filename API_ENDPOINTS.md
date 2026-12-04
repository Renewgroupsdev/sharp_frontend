# Sharp · Complete API list (all screens)

Base URL `https://crm.renewhairandskincare.com/api/employee/`

**Every endpoint except `auth/*` lives under the role id:** `GET {base}/{role_id}/dashboard`, `GET {base}/{role_id}/users`.
The app adds the prefix itself from `user.role_id` (login response) and also sends `X-Role-Id` and `X-Role` headers. The server must confirm that the token's user holds that role (else 403).

Common rules (envelope, errors, list pattern) are in `00-conventions.md`. Login, bootstrap, dashboard and profile detail is in `01-auth-dashboard-profile.md`. This file is the full map.

---

## A. Standard shapes used by every screen

### A1. Envelope
```json
{ "success": true, "code": "OK", "message": "…", "data": {}, "meta": {}, "errors": null }
```

### A2. List response `data` (all list screens)
```json
{
  "items": [ { "id": "1", "…": "…", "actions": ["view", "delete"] } ],
  "stats":   [ { "key": "total", "label": "Total", "value": 18, "icon": "course", "tone": "blue", "filled": true } ],
  "filters": [ { "key": "status", "label": "Status", "type": "select", "icon": "filter", "value": "all",
                 "options": [ { "value": "all", "label": "All status" }, { "value": "published", "label": "Published", "count": 12 } ] } ],
  "tabs":    [ { "key": "courses", "label": "Courses", "count": 18 } ],
  "capabilities": { "create": false, "edit": false, "delete": true, "export": false }
}
```
`meta.pagination` = `{ "page": 1, "per_page": 20, "total": 18, "total_pages": 1, "has_more": false }`.
Query on every list: `page, per_page, search, sort, order` plus one `<filter key>=<value>` per filter. `all` or empty means no filter.

### A3. Mutations
| Action | Response `data` | `code` |
|---|---|---|
| create | `{ "item": {...} }` | `CREATED` (HTTP 201) |
| update | `{ "item": {...} }` | `UPDATED` |
| delete | `{ "id": "12", "deleted": true }` | `DELETED` |
| row action (approve, reject, cancel...) | `{ "item": {...} }` with new `actions` | `OK` |
Errors: 422 `errors{field:[msg]}`, 403 not allowed, 404, 409 conflict with a readable `message`.

### A4. Form schema (create / edit screens)
`GET /{role_id}/<resource>/form?id=` returns `{ "fields": [Field], "values": {…} }`.
```json
{ "key": "role_id", "label": "Role", "type": "select", "required": true, "placeholder": "Choose a role",
  "options": [ { "value": "3", "label": "Mentor" } ], "visible_when": { "role": ["ob","mentor"] },
  "validation": { "min": 2, "max": 80, "pattern": null } }
```
`type`: text, textarea, number, email, phone, password, select, multiselect, date, time, switch, image. `visible_when` hides a field until another field has one of the listed values.

### A5. Role differences
Same endpoint, different answer by role: rows, `actions`, `capabilities`, `filters` options, `stats` and data scope. Example `GET /{role_id}/courses`: Super Admin gets `actions: ["view","delete"]` and every branch; a Trainer gets `actions: ["view"]` and only own courses.

---

## B. Screen index

| # | Screen (route) | Menu key | Endpoints |
|---|---|---|---|
| 1 | Splash | n/a | `GET auth/bootstrap` |
| 2 | Login | n/a | `POST auth/login` |
| 3 | Home dashboard | tab `home` | `GET /{r}/dashboard` |
| 4 | Profile | tab `profile` | `GET /{r}/profile` |
| 5 | Side menu + logout | n/a | menu from login/bootstrap, `POST auth/logout` |
| 6 | Module (Coming soon) | any unbuilt key | none |
| 7 | Access restricted | tab `restricted` | none |
| 8 | Notifications | bell icon | `/{r}/notifications` |
| 9 | User Management (list, create, edit) | `users` | `/{r}/users` |
| 10 | User Profile (student tabs, QR) | row View | `/{r}/users/{id}` and 3 tab endpoints |
| 11 | Institutes | `colleges` | `/{r}/institutes` |
| 12 | Batches | `batches` | `/{r}/batches` |
| 13 | Attendance (Reports, Manual) | `attendance` | `/{r}/attendance/…` |
| 14 | Certificates | `certificates` | `/{r}/certificates` |
| 15 | Course Management (Courses, Categories, Deleted, Students) | `course_list` | `/{r}/courses`, `/{r}/course-categories` |
| 16 | Assignments (List, Settings) | `assignments` | `/{r}/assignments` |
| 17 | Assessments (List, Settings, Groups, Bank) | `assessments` | `/{r}/assessments`, `/{r}/assessment-groups`, `/{r}/assessment-questions` |
| 18 | Quizzes (List, Settings, Groups, Bank) | `quiz` | `/{r}/quizzes`, `/{r}/quiz-groups`, `/{r}/quiz-questions` |
| 19 | Submissions (Quizzes, Assessments, Assignments) | `submissions` | `/{r}/submissions/…` |
| 20 | Gallery (list, upload) | `gallery` | `/{r}/gallery/events` |
| 21 | Event Gallery | tap event | `/{r}/gallery/events/{id}` |
| 22 | Chat list | `community` (non-admin) | `/{r}/chat/conversations` |
| 23 | Chat room | tap chat | `/{r}/chat/conversations/{id}/messages` |
| 24 | Pinned messages | pin row | `/{r}/chat/pinned` |
| 25 | Community Groups (admin) | `community` (admin) | `/{r}/chat/conversations` + members |
| 26 | Shared | n/a | `POST /{r}/uploads`, `/{r}/roles`, `/{r}/permissions` |

`{r}` = `{role_id}`. Unbuilt menu keys `unlock_module`, `my_learning`, `my_attendance`, `my_certificates` open screen 6 until built; give each its own section here when built.

---

## 1. Splash
`GET auth/bootstrap` (token + `X-Role-Id`). `data`: `{ "user", "permissions", "menu", "nav" }` (same objects as login). 401 = expired, app goes to Login.

## 2. Login · logout
`POST auth/login`, `POST auth/logout`, `POST auth/refresh`: full request and responses in `01-auth-dashboard-profile.md` section 1 to 4.

## 3. Home dashboard
`GET /{r}/dashboard`: full response in `01-auth-dashboard-profile.md` section 5. Keys: `focus`, `quick_actions`, `kpis`, `attentionTitle`, `attention`, `activity`.

## 4. Profile
`GET /{r}/profile` → `{ "user": { id, emp_code, name, role_name, email, phone, designation, department, branch{id,name}, join_date } }`.

---

## 8. Notifications
`GET /{r}/notifications?kind=&unread=&page=`
```json
{
  "items": [
    { "id": "n1", "kind": "certificate", "title": "Certificate approved", "message": "Priya R's certificate was issued.",
      "created_at": "2026-12-03T09:40:00Z", "read": false,
      "target": { "screen": "module", "key": "certificates" }, "actions": ["read"] }
  ],
  "filters": [ { "key": "kind", "label": "Type", "type": "select", "value": "all",
                 "options": [ { "value": "all", "label": "All" }, { "value": "certificate", "label": "Certificates", "count": 3 } ] } ],
  "stats": [ { "key": "unread", "label": "Unread", "value": 4, "icon": "alert", "tone": "amber", "filled": true } ],
  "capabilities": { "mark_all_read": true }
}
```
`kind`: user, course, attendance, certificate, community, chat, gallery, security, system.
`target.screen`: users, institutes, batches, gallery, galleryEvent{eventId}, chat, chatRoom{conversationId,messageId}, pinned{conversationId}, community, notifications, module{key}.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/{r}/notifications/{id}/read` | none | `{ "item": {...} }` |
| POST | `/{r}/notifications/read-all` | none | `{ "updated": 4 }` |
| GET | `/{r}/notifications/unread-count` | none | `{ "count": 4 }` (bell badge) |

---

## 9. User Management
`GET /{r}/users?search=&role=&status=&institute=&batch=&page=`
Item
```json
{ "id": "5", "code": "SH2026/FCM/0422", "name": "Keerthana V", "username": "keerthana", "email": "k@x.com", "mobile": "9876543210",
  "role": "student", "role_label": "Student", "institute_id": "2", "institute": "ABC College", "batch": "SHARP Batch 03",
  "status": "active", "status_label": "Active", "last_sign_in": "2026-12-01T08:00:00Z",
  "specialists": [], "short_description": "", "biography": "", "has_profile": false,
  "actions": ["view", "edit", "suspend", "reset_password", "delete"] }
```
Stats: `total`, `active`, `suspended`, `invited`. Filters: `role` (options from the roles this user may manage), `status`, `institute`, `batch` (depends on `institute`: when `institute` is sent, `batch` options are that institute's batches). Capabilities: `create`, `export`.

| Method | Path | Body | Response / notes |
|---|---|---|---|
| GET | `/{r}/users/form?id=` | | field schema. Fields: role, institute_id, batch, name, username, password, mobile, email, and when `has_profile` roles (ob, mentor, member, institution): specialists, short_description, biography. Options (roles, institutes, batches) dynamic. |
| POST | `/{r}/users` | `{ role, institute_id, batch, name, username, password, mobile, email, specialists[], short_description, biography }` | 201 `{ item }`. 422 e.g. `errors.username: ["Already used."]` |
| GET | `/{r}/users/{id}` | | `{ item, actions }` |
| PUT | `/{r}/users/{id}` | same, `password` optional | `{ item }` |
| POST | `/{r}/users/{id}/status` | `{ "status": "suspended" }` | `{ item }` |
| POST | `/{r}/users/{id}/reset-password` | none | `{ "temporary_password": "Ab12…", "sent_to": "k@x.com" }` |
| DELETE | `/{r}/users/{id}` | | `{ id, deleted: true }`; 409 if the user cannot be removed |

## 10. User Profile (student profile screen)
`GET /{r}/users/{id}` → `{ "item": {…user fields…}, "tabs": [ {"key":"learning","label":"Learning"}, {"key":"attendance","label":"Attendance"}, {"key":"certificates","label":"Certificates"} ], "qr": { "text": "https://crm…/verify/SH2026-FCM-0422" }, "actions": [] }`.
`tabs` is empty for non-students (the app then shows the normal profile). The QR string is generated by the server.

`GET /{r}/users/{id}/learning`
```json
{ "items": [ { "id": "c1", "title": "Professional Communication Skills", "status": "in_progress", "progress": 62,
    "materials_completed": 14, "last_accessed": "2026-12-01T10:00:00Z",
    "modules": [ { "id": "m1", "title": "Introductions", "done": 3, "total": 4 } ] } ],
  "stats": [ { "key": "courses", "label": "Courses", "value": 2, "icon": "course", "filled": true } ] }
```
`GET /{r}/users/{id}/attendance?from=&to=`
```json
{ "summary": { "days": 20, "present": 18, "absent": 2, "percent": 90 },
  "items": [ { "date": "2026-12-01", "status": "present", "marked_by": "Mentor A" } ] }
```
`GET /{r}/users/{id}/certificates`
```json
{ "items": [ { "id": "9", "course": "Professional Communication Skills", "score": 82, "attendance": 90, "course_status": "completed",
    "progress": 100, "certificate_status": "issued", "number": "SHARP-2026-00012", "issued_on": "2026-11-30",
    "qr_link": "https://crm…/verify/SHARP-2026-00012", "actions": ["download"] } ] }
```

## 11. Institutes
`GET /{r}/institutes?search=&status=&city=`
Item `{ id, code, name, city, principal, phone, email, status, status_label, students, actions: ["edit","delete"] }`. Stats: `total`, `active`, `inactive`, `students`. Filters: `status`, `city`. Capabilities: `create`.
`GET /{r}/institutes/form?id=` fields: name, city, principal, phone, email, active (switch).
`POST /{r}/institutes` body `{ name, city, principal, phone, email, active }` → 201 `{ item }` (the server makes `code`). `PUT /{r}/institutes/{id}`. `DELETE /{r}/institutes/{id}` (409 "This institute still has 24 students.").

## 12. Batches
`GET /{r}/batches?search=&status=&institute=&course=`
Item `{ id, name, start_date, end_date, seats, mentors, status, status_label, institute_ids[], institutes[{id,name}], course_ids[], courses[{id,name}], students, actions: ["edit","delete"] }`. Stats: `total`, `upcoming`, `in_progress`, `closed`. Filters: `status`, `institute`, `course`. Capabilities: `create`.
`GET /{r}/batches/form?id=` fields: name (with `suggested` value), start_date, end_date, seats, mentors, status, institute_ids (multiselect), course_ids (multiselect). Options dynamic (`GET /{r}/courses` is not needed).
`POST /{r}/batches`, `PUT /{r}/batches/{id}`, `DELETE /{r}/batches/{id}` (409 when students are enrolled). 422 for date order (`end_date` before `start_date`).

## 13. Attendance
Tabs from the server: `[{key:"reports",label:"Reports",count:12},{key:"manual",label:"Mark manually",count:5}]`.

`GET /{r}/attendance/reports?search=&status=&batch=&college=&date=`
Item `{ id, student_id, name, code, college, batch, date, reported, status, marked_by, remark, actions: ["mark_present","mark_absent"] }` (`reported`: present|absent, `status`: pending|present|absent). Stats: `total`, `pending`, `present`, `absent`. Filters: `status`, `batch`, `college`, `date`. Capabilities: `bulk_mark`.
`POST /{r}/attendance/reports/{id}/mark` body `{ "status": "present", "actor_id": "u7", "remark": "Medical reason" }` → `{ item }`.
`POST /{r}/attendance/reports/bulk-mark` body `{ "ids": ["1","2"], "status": "present", "actor_id": "u7", "remark": "" }` → `{ "updated": 2, "items": [...] }`.

`GET /{r}/attendance/unmarked?date=2026-12-03&batch=&college=&search=` (Manual tab)
Item `{ id, name, code, college, batch, actions: ["mark_present","mark_absent"] }`.
`POST /{r}/attendance/manual` body `{ "date": "2026-12-03", "student_ids": ["5","6"], "status": "absent", "actor_id": "u7", "remark": "On official duty" }` → `{ "created": 2 }`.

`GET /{r}/attendance/actors` ("Acting as" picker) → `{ "items": [ { "id": "u7", "name": "Mentor A", "role": "Mentor", "label": "Mentor A — Mentor" } ], "default_id": "u7" }`. `GET /{r}/attendance/reasons` → `{ "items": ["Medical reason", "GPS / network issue", "On official duty", "Forgot to report"] }`.

## 14. Certificates
`GET /{r}/certificates?search=&status=&course=`
Item `{ id, student_name, student_code, course, score, attendance, note, status, status_label, number, issued_on, actions }`. Actions by status: pending `["preview","approve","reject","delete"]`; issued `["view","download","cancel"]`; rejected/cancelled `["view","delete"]`. Stats: `total`, `pending`, `issued`, `rejected`. Filters: `status` (pending, issued, rejected, cancelled), `course`.
`GET /{r}/certificates/{id}` → `{ item, preview: { "html": "…", "qr": { "text": "…" } }, actions }`.
`POST /{r}/certificates/{id}/approve` → `{ item }` (server assigns `number`, e.g. `SHARP-2026-00013`, and `issued_on`). `POST …/reject` body `{ "reason": "" }`. `POST …/cancel` body `{ "reason": "" }`. `GET …/download` → `{ "url": "https://…/cert.pdf", "file_name": "SHARP-2026-00013.pdf", "expires_at": "…" }`. `DELETE /{r}/certificates/{id}` → deleted.
409 examples: approving an already approved certificate.

## 15. Course Management
Tabs `[{courses},{categories},{deleted}]` with counts.
`GET /{r}/courses?search=&status=&category=&deleted=0`
Item
```json
{ "id": "12", "code": "CRS-012", "title": "HTML5, CSS3 and JavaScript Foundations", "category": "Web", "mentors": ["Arun"], "batches": ["SHARP Batch 03"],
  "delivery": "Online", "level": "Beginner", "duration_hours": 24, "scope": "Public", "status": "published", "students": 18,
  "thumbnail": null, "deleted_on": null, "actions": ["view", "approve", "delete"] }
```
Stats: `total`, `published`, `draft`, `archived`. Filters: `status`, `category`.
`GET /{r}/courses/{id}` → `{ item: {…above, "about", "learn": [], "requirements": [], "chapters": [ { "id", "title", "lessons": [ { "id", "title", "type": "video|document|task", "minutes": 12 } ] } ] }, actions }`.
`GET /{r}/courses/{id}/students?search=` → `{ items: [ { id, name, code, college, batch, progress } ], filters: [batch], stats: [{total}] }`.
`POST /{r}/courses/{id}/approve` → `{ item }` (draft becomes published). `DELETE /{r}/courses/{id}` → soft delete, `{ item }` with `deleted_on`.
Categories: `GET /{r}/course-categories` items `{ id, name, description, courses, active, actions: [] }`.
Deleted: `GET /{r}/courses?deleted=1` (items carry `deleted_on`, actions `["view"]`; add `"restore"` when allowed, `POST /{r}/courses/{id}/restore`).

## 16. Assignments
`GET /{r}/assignments?search=&status=&course=`
Item `{ id, title, course, module, topic, due_date, marks, min_percent, instructions, attachment: { name, size_kb, url } | null, status, students_count, actions: ["view","delete","download"] }`.
Stats: `total`, `published`, `draft`, `closed`. Filters: `status`, `course`. Tabs: `list`, `settings`.
`GET /{r}/assignments/{id}` → `{ item, students: [ { id, name, code, state: "pending|submitted|graded", submitted_on, marks } ], actions }`.
`GET /{r}/assignments/{id}/download` → `{ url, file_name }`. `DELETE /{r}/assignments/{id}`.
Settings tab: `GET /{r}/assignments/{id}/settings`
```json
{ "values": { "time_per_question": 1, "question_review": true, "multiple_attempts": true, "show_explanation": true, "see_score_report": true,
    "random_questions": false, "same_questions_page": false, "see_answer_sheets": true, "show_total_correct": true, "answer_sheet": "correct" },
  "schema": {
    "switches": [ { "key": "question_review", "label": "Question review" }, { "key": "random_questions", "label": "Random questions" } ],
    "answer_sheet": [ { "value": "correct", "label": "Show correct answers" }, { "value": "wrong", "label": "Show only wrong answers" }, { "value": "hidden", "label": "Don't reveal answers" } ],
    "time_per_question": { "min": 1, "max": 999, "label": "Time per question (minutes)" } } }
```
`PUT /{r}/assignments/{id}/settings` body `{ values }` → `{ values }`. 422 `errors.time_per_question`.

## 17. Assessments
`GET /{r}/assessments?search=&status=&course=` item `{ id, title, course, module, topic, pass_percent, status, group_ids[], marks, questions, actions: ["view","delete"] }`. Stats: `total`, `published`, `draft`, `closed`. Filters: `status`, `course`. Tabs: `list`, `settings` (`groups`, `bank` exist but are hidden today: the server may send them in `tabs` to show them).
`GET /{r}/assessments/{id}` → `{ item, groups: [ { id, name, questions, marks } ], questions: [Question], actions }`.
`DELETE /{r}/assessments/{id}`.
Groups: `GET /{r}/assessment-groups` item `{ id, name, questions, marks, used_by, actions: ["view","delete"] }`; `DELETE` → 409 `"This group is used by 2 assessments. Remove it from them first."`.
Bank: `GET /{r}/assessment-questions?group=&type=&search=` item `{ id, group_id, group, text, type: "multiple|single|truefalse|long", marks, image, options: [ { text, correct } ], actions }`. Filters: `group`, `type`. `DELETE /{r}/assessment-questions/{id}`.
Settings: `GET /{r}/assessments/{id}/settings` → same as assignment settings plus `pass_percent` (1–100) and `group_ids[]`, with `schema.groups: [ { id, name, questions, marks } ]` and `total_marks`. `PUT …/settings`.

## 18. Quizzes
Same as 17 with paths `/{r}/quizzes`, `/{r}/quiz-groups`, `/{r}/quiz-questions`, `/{r}/quizzes/{id}/settings`. Settings add `questions_per_student` (0 to 999; 0 = everyone gets all questions) with `schema.questions_per_student: { min: 0, max: 999, hint: "0 gives everyone all questions…" }`.

## 19. Submissions
Tabs `[{quiz},{assessment},{assignment}]` with counts.
`GET /{r}/submissions/quizzes?search=&status=&range=7|30` (and `/assessments`)
```json
{ "items": [ { "id": "s1", "student": "Keerthana V", "code": "SH2026/FCM/0422", "avatar_url": null,
      "title": "Module 1 Quiz: Introductions", "course": "Professional Communication Skills", "pass_percent": 60,
      "attempts_count": 5, "best_percent": 76, "last_attempt_at": "2026-11-27T15:34:00Z", "status": "review", "status_label": "Needs review",
      "attempts": [ { "id": "t5", "no": 5, "submitted_at": "2026-11-27T15:34:00Z", "percent": 41, "status": "review", "actions": ["view"] } ],
      "actions": ["view"] } ],
  "stats": [ { "key": "students", "label": "Students", "value": 2 }, { "key": "attempts", "label": "Attempts", "value": 9 },
             { "key": "passed", "label": "Passed", "value": 1 }, { "key": "failed", "label": "Not passed", "value": 0 }, { "key": "review", "label": "Needs review", "value": 1 } ],
  "filters": [ { "key": "status", "options": [ "all", "passed", "failed", "review", "timedout", "progress" ] }, { "key": "range", "options": [ "all", "7", "30" ] } ] }
```
(Every filter keeps the full `{ value, label, count }` option form of A2.)
`GET /{r}/submissions/attempts/{attempt_id}` (attempt sheet)
```json
{ "item": { "id": "t5", "no": 5, "student": "Keerthana V", "code": "SH2026/FCM/0422", "title": "Module 1 Quiz: Introductions", "pass_percent": 60,
    "marks": 7, "total_marks": 17, "percent": 41, "time_taken_seconds": 165, "started_at": "…", "submitted_at": "…", "status": "review",
    "correct": 3, "wrong": 3,
    "answers": [ { "id": "a1", "question": "Write a short email…", "long": true, "max_marks": 5, "awarded": null, "student_answer": "test",
        "correct_answer": "Clear subject, polite greeting…", "feedback": null, "actions": ["mark"] } ] } }
```
`POST /{r}/submissions/attempts/{attempt_id}/answers/{answer_id}/mark` body `{ "marks": 4, "feedback": "Good structure." }` → `{ item }` (the attempt with recomputed `marks`, `percent`, `status`: passed, failed or review). 422 `errors.marks: ["Marks must be from 0 to 5."]`.
`GET /{r}/submissions/assignments?search=&status=&assignment=&range=` item `{ id, student, code, version, assignment, course, due, submitted, status: "waiting|under_review|graded", score, out_of, review, actions: ["view"] }`; stats `submissions, waiting, under_review, graded`.

## 20. Gallery
`GET /{r}/gallery/events?search=&type=photo|video&event=`
Item `{ id, title, event_name, date, description, counts: { files, photos, videos }, cover_url, items: [ { id, title, file_name, type, size_bytes, url, thumb_url, actions: ["rename","delete"] } ], actions: ["view","upload","delete"] }`. Filters: `type` (Photos and videos, Photos, Videos), `event`. Capabilities: `upload`, `rename`, `delete`; plus `limits: { max_files, image_mb, video_mb, formats }` so the upload sheet limits are dynamic.
`POST /{r}/gallery/events` (multipart: `title, event_name, date, description, files[]`) → 201 `{ item }`. `POST /{r}/gallery/events/{id}/items` (multipart `files[]`, `title`) adds to an event. `PUT /{r}/gallery/events/{id}/items/{item_id}` body `{ "title": "…" }`. `DELETE /{r}/gallery/events/{id}/items/{item_id}` → `{ item: event }`. `DELETE /{r}/gallery/events/{id}`. 422 `errors.files` for size or type.

## 21. Event Gallery
`GET /{r}/gallery/events/{id}?type=` → `{ item: event with items, filters: [type], capabilities }`.

## 22. Chat list
`GET /{r}/chat/conversations?tab=all|group|announcement&search=`
Item `{ id, kind: "group|announcement|personal", scope: "org|course|custom", title, created_by, member_ids[], member_count, pinned, unread, last_message: { id, sender_id, sender_name, type, text, created_at, deleted }, actions: ["open","pin"] }`. Tabs from the server: `[{all},{group},{announcement}]` (personal is hidden). Stats: `{ pinned_total }`. Capabilities: `create_group`, `create_channel`, `manage`.
`GET /{r}/chat/people?search=` → `{ items: [ { id, name, role_key, role_label, institute_id, institute_name, batch, code, last_seen } ], filters: [role, institute, batch] }`.
`POST /{r}/chat/conversations` body `{ "kind": "group|announcement", "title": "Batch 03", "member_ids": ["5","6"] }` → 201 `{ item }`.
`POST /{r}/chat/conversations/{id}/pin` / `…/unpin`.

## 23. Chat room
`GET /{r}/chat/conversations/{id}` → `{ item, members: [ChatPerson], capabilities: { send, mention, manage, delete_any } }`.
`GET /{r}/chat/conversations/{id}/messages?before=<message_id>&limit=30`
Message `{ id, conversation_id, sender_id, sender_name, type: "text|image|video|file", text, attachment: { name, size_bytes, url } | null, created_at, pinned, deleted, status: "sent|read", actions: ["pin","delete"] }`. `meta.next_cursor` for older pages.
`POST /{r}/chat/conversations/{id}/messages` body `{ type, text, attachment_id? }` (upload first with `/{r}/uploads`) → 201 `{ item }`. Limits (image, video, file MB) come from `GET …/conversations/{id}` `capabilities.limits`.
`DELETE /{r}/chat/conversations/{id}/messages/{message_id}`. `POST …/messages/{message_id}/pin` and `/unpin`. `POST /{r}/chat/conversations/{id}/read` → `{ unread: 0 }`.
Polling every 10 s on `GET …/messages?after=<last_id>`; realtime socket can be added later without changing these shapes.

## 24. Pinned messages
`GET /{r}/chat/pinned?conversation_id=` → `{ items: [ { message: Message, conversation: { id, title } } ] }`.

## 25. Community Groups (admin)
`GET /{r}/chat/conversations?manage=1&kind=group|announcement` plus:
`PUT /{r}/chat/conversations/{id}` body `{ "title": "…" }` (rename). `POST /{r}/chat/conversations/{id}/members` body `{ "user_ids": ["5"] }` → `{ item }`. `DELETE /{r}/chat/conversations/{id}/members/{user_id}` → `{ item }`. `DELETE /{r}/chat/conversations/{id}`. Actions on rows: `["rename","members","delete"]`. 403 for roles without `chat.manage`.

## 26. Shared endpoints
* `POST /{r}/uploads` multipart `file`, `type=image|video|document` → `{ "id": "f9", "url": "https://…", "thumb_url": null, "mime": "image/jpeg", "size": 183220 }`.
* Role management (Super Admin): `GET/POST /{r}/roles`, `GET /{r}/roles/form`, `PUT/DELETE /{r}/roles/{id}`, `GET /{r}/permissions`, `PUT /{r}/roles/{id}/menu`, `PUT /{r}/roles/{id}/dashboard`. Details in `01-auth-dashboard-profile.md` section 7.

---

## C. Permission keys (per module)
`dashboard.view`, `profile.view`, `notifications.view`, `users.{view,create,edit,delete}`, `institutes.{view,create,edit,delete}`, `batches.{view,create,edit,delete}`, `attendance.{view,mark,bulk}`, `certificates.{view,approve,reject,cancel,delete,download}`, `courses.{view,approve,delete}`, `assignments.{view,delete}`, `assessments.{view,delete}`, `quizzes.{view,delete}`, `submissions.{view,mark}`, `gallery.{view,edit,delete}`, `chat.{use,manage}`, `roles.{view,create,edit,delete}`.
Row `actions` and screen `capabilities` are the result of these permissions on that role.

## D. Build order for the backend
1. `auth/*`, roles, permissions, menu → 2. `dashboard`, `profile` → 3. users, institutes, batches → 4. courses, assignments, assessments, quizzes → 5. attendance, certificates, submissions → 6. gallery, uploads, notifications → 7. chat.
