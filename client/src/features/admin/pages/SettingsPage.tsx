import { useState, type FormEvent } from "react";
import { describeApiError, isApiError } from "../../../shared/api/http";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { Button } from "../../../shared/ui/Button";
import { Field, Input, Textarea } from "../../../shared/ui/Field";
import { useToast } from "../../../shared/ui/toast/useToast";
import type { AdminSettings, AdminSettingValues } from "../api/types";
import { LoadError, Loading } from "../../../shared/components/LoadState";
import { useAdminSettings, useSaveAdminSettings } from "../hooks/useAdminQueries";
import { when } from "../lib/format";

function SettingsForm({ settings }: { settings: AdminSettings }) {
  const toast = useToast();
  const save = useSaveAdminSettings();
  const [values, setValues] = useState<AdminSettingValues>(settings.values);
  const errors = isApiError(save.error) ? (save.error.fieldErrors ?? {}) : {};
  const change = (key: keyof AdminSettingValues, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const dirty = (Object.keys(values) as (keyof AdminSettingValues)[]).some((key) => values[key].trim() !== settings.values[key]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(values, {
      onSuccess: (saved) => {
        setValues(saved.values);
        toast.show({ title: "System configuration saved", tone: "success" });
      },
      onError: (error) => {
        if (isApiError(error) && error.fieldErrors) return;
        const { title, detail } = describeApiError(error);
        toast.show({ title: "The settings were not saved", description: `${title}. ${detail}`, tone: "danger" });
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby="school-settings" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 font-sans text-ink">
      <div className="flex flex-col gap-1">
        <h2 id="school-settings" className="m-0 text-section font-semibold">School details</h2>
        <p className="m-0 text-body text-muted">
          Saved in the LMS database and shown on the sign-in page.
          {settings.updatedAt ? ` Last changed ${when(settings.updatedAt)}.` : " Not set yet."}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
        <Field label="School name" hint="Up to 120 characters." error={errors.schoolName?.[0]}>
          <Input value={values.schoolName} maxLength={120} onChange={(event) => change("schoolName", event.target.value)} />
        </Field>
        <Field label="Support email" hint="Where people ask for help signing in." error={errors.supportEmail?.[0]}>
          <Input type="email" value={values.supportEmail} maxLength={200} autoComplete="off" onChange={(event) => change("supportEmail", event.target.value)} />
        </Field>
      </div>
      <Field label="Sign-in notice" hint="One short message above the sign-in form, such as a maintenance window. Leave empty for none. Up to 500 characters." error={errors.signInNotice?.[0]}>
        <Textarea value={values.signInNotice} maxLength={500} rows={3} onChange={(event) => change("signInNotice", event.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.isPending} loadingLabel="Saving…" disabled={!dirty}>Save changes</Button>
        <Button type="button" variant="secondary" disabled={!dirty || save.isPending} onClick={() => { setValues(settings.values); save.reset(); }}>Discard changes</Button>
      </div>
    </form>
  );
}

/**
 * System configuration (D-105): the few settings the LMS keeps itself, saved through the API and
 * audited, and the server's own settings shown for reference.
 */
export default function SettingsPage() {
  const settings = useAdminSettings();

  return (
    <>
      <PageHeader title="System configuration" description="What the LMS itself keeps. School records, accounts and terms are configured in ISMS." />
      {settings.isError ? (
        <LoadError error={settings.error} what="The system configuration" onRetry={() => void settings.refetch()} />
      ) : !settings.data ? (
        <Loading label="Loading system configuration" lines={6} />
      ) : (
        <>
          <SettingsForm settings={settings.data} />
          <section aria-labelledby="server-settings" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 font-sans text-ink">
            <div className="flex flex-col gap-1">
              <h2 id="server-settings" className="m-0 text-section font-semibold">Server settings</h2>
              <p className="m-0 text-body text-muted">Set where the LMS API is hosted, by whoever deploys it. Shown here for reference; they cannot be changed from this page.</p>
            </div>
            <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 @2xl:grid-cols-2">
              {settings.data.server.map((item) => (
                <div key={item.name} className="flex flex-col gap-0.5">
                  <dt className="text-body font-medium text-muted">{item.name}</dt>
                  <dd className="m-0 text-card-title font-semibold">{item.value}</dd>
                  <dd className="m-0 text-body text-muted">{item.help}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
    </>
  );
}
