# Admin user flow

The Admin journey in the TMCC LMS (D-105): sign in, review the dashboard, look up people, classes and terms, read the audit log, download reports, and change the few settings the LMS keeps. Everything on screen is read from the LMS API. School records (students, staff, subjects, classes, class lists, terms) come from ISMS and are read-only here; activity, learning figures, audit records and settings come from the LMS database. Nothing is kept in the browser and there is no sample data.

```mermaid
flowchart TD
    START([Open /admin]) --> AUTH{Signed in as an admin?}
    AUTH -->|No| LOGIN[/login: ISMS super-admin account, or the demo admin in Demo mode/]
    LOGIN --> AUTH
    AUTH -->|Yes| OVERVIEW[Overview: Total students, Total faculty, Active courses, Active users]
    OVERVIEW --> PANELS[Course activity · Student activity · System activity · Learning analytics · Integration status · Recent activity]
    PANELS --> ROUTE{Choose a page, a total, or a quick action}

    ROUTE -->|Courses| COURSES[Course management]
    COURSES --> CLASSES[Classes: search, term filter, what each class holds in the LMS]
    CLASSES --> CLASSLIST[Class list dialog: the students ISMS enrolled]
    COURSES --> SUBJECTS[Subjects: the ISMS catalog, LMS classes per subject]

    ROUTE -->|People and access| USERS[User management: Students · Staff · Signed in to the LMS]
    ROUTE -->|People and access| ROLES[Role management: Admin, Instructor, Student and their ISMS account types]

    ROUTE -->|Oversight| AUDIT[Audit logs: search, category, role and date filters; export CSV]
    ROUTE -->|Oversight| REPORTS[System reports: Class activity, Learning summary, LMS accounts, Audit log]

    ROUTE -->|System| TERMS[Academic terms: current term, school years, semesters]
    ROUTE -->|System| SETTINGS[System configuration]
    SETTINGS --> CONFIG{School name, support email, sign-in notice valid?}
    CONFIG -->|No| CONFIG_ERROR[The API's message under the field]
    CONFIG_ERROR --> SETTINGS
    CONFIG -->|Yes| CONFIG_SAVE[(Saved in the LMS database)]
    CONFIG_SAVE --> AUDIT_EVENT[Audit record: which settings changed, never the values]
    CONFIG_SAVE --> NOTICE[Sign-in page shows the notice and support email]

    REPORTS --> DOWNLOAD[CSV written by the API] --> AUDIT_EVENT
    AUDIT --> DOWNLOAD

    OVERVIEW -. 5 minutes without activity .-> SIGNOUT([Signed out, back to /login])
    ROUTE -->|Log out| SIGNOUT
```

## Flow stages

1. **Sign in:** `/admin` asks for sign-in like every workspace and returns to the page asked for. Where the LMS API signs people in with ISMS accounts, an ISMS super admin (account type 1) becomes an LMS admin and opens only the Admin workspace. In Demo mode the demo admin account opens it. The session ends after 5 minutes without activity.
2. **Dashboard:** the four totals open their directories. Students, faculty and courses are ISMS head counts for the current term; Active users counts LMS sign-ins in the last 30 days. Course activity (materials, coursework and announcements posted), Student activity (work handed in) and System activity (sign-ins and recorded changes) are counted per day for 7 days or per week for 30. Learning analytics follows the gradebook rules. Integration status reports the ISMS API, the school directory, the LMS database, class sync, sign-in and class meetings.
3. **Look up records:** User management lists students and staff from ISMS and adds when each person last signed in to the LMS. Course management lists the classes the LMS has synced, with each class list, and the ISMS subject catalog. Academic terms shows the current term. None of these can be edited: they are changed in ISMS.
4. **Roles:** Role management shows the three roles the LMS API enforces, the ISMS account types that receive each, and what each can and cannot do. A role changes when the person's ISMS account changes.
5. **Oversight:** Audit logs show who did what and when (metadata only), filtered by the API. System reports are CSV files the API writes from current records. Every download is itself recorded.
6. **Configure:** System configuration saves the school name, support email and sign-in notice in the LMS database. Server settings (data source, time zone, session lengths, upload limits) are shown for reference.

## Boundaries

- When the ISMS gateway cannot answer, totals and directories show only what the LMS has synced, under a note that says so. A section that cannot load shows an error with a retry, never stand-in figures.
- Audit records hold the actor, role, category, action, target, time and a short summary. They never hold answers, submission text, comments, feedback, or the values of settings.
- The LMS does not write to ISMS.

Implementation references: [Admin workspace and routes](../src/features/admin/AdminApp.tsx), [pages](../src/features/admin/pages/), [API calls](../src/features/admin/api/admin.ts), the LMS API's [admin endpoints](../../server/src/Lms.Api/Admin/AdminEndpoints.cs), and the journeys' spec [`e2e/admin-flow.spec.ts`](../e2e/admin-flow.spec.ts).
