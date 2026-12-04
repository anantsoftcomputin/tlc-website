import type { Metadata } from "next";
import Image from "next/image";
import { loginReturnTo } from "@/lib/auth/login-return-to";
import { dashboardPath } from "@tlc/shared";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/login-form";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  const { next, mode } = await searchParams;
  const returnTo = loginReturnTo(next);
  const user = await getSessionUser();
  if (user)
    redirect(
      user.role === "customer" && returnTo
        ? returnTo
        : dashboardPath(user.role),
    );
  return (
    <div className="admin-login-page">
      <aside>
        <Image
          src="/images/destinations/rajasthan-amber.jpg"
          alt="Amber Fort courtyard in Rajasthan"
          fill
          sizes="45vw"
        />
        <div />
        <section>
          <p className="eyebrow light">
            {returnTo?.startsWith("/plan-my-trip")
              ? "YOUR TLC HOLIDAY"
              : "TLC Operations"}
          </p>
          <h2>
            {returnTo?.startsWith("/plan-my-trip")
              ? "One step closer to a holiday that’s yours."
              : "Every great journey starts with a well-managed promise."}
          </h2>
        </section>
      </aside>
      <AdminLoginForm
        returnTo={returnTo}
        initialRegister={mode === "register"}
      />
    </div>
  );
}
