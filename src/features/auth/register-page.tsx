import { Button, Notice, PageHeader, PasswordField, TextField, TextLink } from '../../shared/components/index.ts';
import { useForm } from '../../shared/hooks/use-form.ts';
import { useSession } from '../../shared/hooks/session.tsx';
import { paths } from '../../shared/paths.ts';
import { PASSWORD_MIN, validateRegistration } from './validation.ts';

export function RegisterPage() {
  const { register } = useSession();
  const form = useForm({
    initial: { name: '', email: '', password: '', confirm: '' },
    validate: validateRegistration,
    submit: async ({ name, email, password }) => void (await register({ name: name.trim(), email: email.trim(), password })),
    fieldErrors: (error) => (error.status === 409 ? { email: 'There is already an account with this email address.' } : {}),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Create your account" subtitle="Your projects are visible only to you" />
      <form {...form.formProps} className="space-y-5" aria-label="Create account">
        <TextField label="Name" autoComplete="name" {...form.field('name')} />
        <TextField label="Email address" type="email" autoComplete="email" {...form.field('email')} />
        <PasswordField label="Password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters.`} {...form.field('password')} />
        <PasswordField label="Repeat password" autoComplete="new-password" {...form.field('confirm')} />
        {form.formError && <Notice tone="error">{form.formError}</Notice>}
        <Button type="submit" variant="primary" className="w-full" busy={form.busy} busyLabel="Creating account…">Create account</Button>
      </form>
      <p className="text-sm"><TextLink to={paths.login}>Already have an account? Sign in</TextLink></p>
    </div>
  );
}
