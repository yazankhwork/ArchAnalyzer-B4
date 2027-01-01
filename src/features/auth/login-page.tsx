import { Button, Notice, PageHeader, PasswordField, TextField, TextLink } from '../../shared/components/index.ts';
import { useForm } from '../../shared/hooks/use-form.ts';
import { useSession } from '../../shared/hooks/session.tsx';
import { paths } from '../../shared/paths.ts';
import { validateSignIn } from './validation.ts';

export function LoginPage() {
  const { state, signIn } = useSession();
  const form = useForm({
    initial: { email: '', password: '' },
    validate: validateSignIn,
    // The guard in app/guards.tsx opens the next page as soon as the session exists.
    submit: async ({ email, password }) => void (await signIn({ email: email.trim(), password })),
  });
  const guest = state.status === 'guest' ? state.reason : 'none';

  return (
    <div className="space-y-6">
      <PageHeader title="Welcome back" subtitle="Sign in to your projects" />
      {guest === 'expired' && <Notice tone="warn">Your session has ended. Please sign in again.</Notice>}
      {guest === 'signed-out' && <Notice tone="success">You are signed out.</Notice>}
      <form {...form.formProps} className="space-y-5" aria-label="Sign in">
        <TextField label="Email address" type="email" autoComplete="email" {...form.field('email')} />
        <PasswordField label="Password" autoComplete="current-password" {...form.field('password')} />
        {form.formError && <Notice tone="error">{form.formError}</Notice>}
        <Button type="submit" variant="primary" className="w-full" busy={form.busy} busyLabel="Signing in…">Sign in</Button>
      </form>
      <p className="text-sm"><TextLink to={paths.register}>New here? Create an account</TextLink></p>
    </div>
  );
}
