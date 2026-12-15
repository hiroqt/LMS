import { Check, X } from "lucide-react";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { Badge } from "../../../shared/ui/Badge";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { useAdminRoles } from "../hooks/useAdminQueries";
import { plural } from "../lib/format";

/**
 * Role management (D-105): the three roles the LMS API enforces, which ISMS account types get
 * each, and how many people have used it. Read-only: a person's role follows their ISMS account.
 */
export default function RolesPage() {
  const roles = useAdminRoles();

  return (
    <>
      <PageHeader
        title="Role management"
        description="A person's LMS role comes from their ISMS account type. To change what someone can do, change their account in ISMS; the LMS follows at their next sign-in."
      />
      {roles.isError ? (
        <LoadError error={roles.error} what="The roles" onRetry={() => void roles.refetch()} />
      ) : !roles.data ? (
        <Loading label="Loading roles" lines={6} />
      ) : (
        <>
          {!roles.data.signInWithIsmsAccounts && (
            <p role="note" className="m-0 rounded-control bg-info-soft p-3 font-sans text-body text-info">
              Sign-in with ISMS accounts is off on this server, so nobody has these roles from an account yet.
            </p>
          )}
          <ul aria-label="Roles" className="m-0 grid list-none grid-cols-1 gap-4 p-0 @4xl:grid-cols-3">
            {roles.data.items.map((role) => (
              <li key={role.key} className="flex">
                <section aria-labelledby={`role-${role.key}`} className="flex flex-1 flex-col gap-4 rounded-card border border-line bg-surface p-5 font-sans text-ink">
                  <div className="flex flex-col gap-1">
                    <h2 id={`role-${role.key}`} className="m-0 text-section font-semibold">{role.name}</h2>
                    <p className="m-0 text-body text-muted">{role.description}</p>
                  </div>
                  <dl className="m-0 flex flex-col gap-2 text-body">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-muted">ISMS account type</dt>
                      <dd className="m-0 flex flex-wrap gap-1">{role.ismsAccountTypes.map((type) => <Badge key={type}>Type {type}</Badge>)}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-muted">Signed in so far</dt>
                      <dd className="m-0 font-semibold tabular-nums">{plural(role.signedIn, "person", "people")}</dd>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-muted">Active in 30 days</dt>
                      <dd className="m-0 font-semibold tabular-nums">{plural(role.activeThisMonth, "person", "people")}</dd>
                    </div>
                  </dl>
                  <div className="flex flex-col gap-2">
                    <h3 className="m-0 text-card-title font-semibold">Can</h3>
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-body">
                      {role.can.map((item) => <li key={item} className="flex items-start gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />{item}</li>)}
                    </ul>
                  </div>
                  <div className="flex flex-col gap-2">
                    <h3 className="m-0 text-card-title font-semibold">Cannot</h3>
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-body">
                      {role.cannot.map((item) => <li key={item} className="flex items-start gap-2"><X aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />{item}</li>)}
                    </ul>
                  </div>
                </section>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
