import type { Metadata } from "next";
import Link from "next/link";
import { company, planningConditions } from "@/lib/company";
export const metadata: Metadata = {
  title: "Terms & planning conditions",
  description:
    "Understand your TLC travel proposal, hotel availability and booking-specific conditions before confirming your holiday.",
};
export default function TermsPage() {
  return (
    <article className="policy-page">
      <span className="eyebrow">TRAVEL WITH CLARITY</span>
      <h1>Terms &amp; planning conditions</h1>
      <p>
        Your holiday deserves clear expectations. These conditions explain how
        to use a TLC planning proposal. Your final written quote will contain
        the specific payment, cancellation, refund and supplier terms for your
        booking.
      </p>
      {planningConditions.map((item) => (
        <section key={item.title}>
          <h2>{item.title}</h2>
          <p>{item.text}</p>
        </section>
      ))}
      <section>
        <h2>Third-party services</h2>
        <p>
          Google Maps information is supplied by Google and is subject to{" "}
          <a
            href="https://maps.google.com/help/terms_maps/"
            target="_blank"
            rel="noreferrer"
          >
            Google Maps terms
          </a>{" "}
          and{" "}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noreferrer"
          >
            Google’s privacy policy
          </a>
          . Third-party price comparison links open the provider’s website,
          where current rates and conditions apply.
        </p>
      </section>
      <section>
        <h2>Speak with TLC</h2>
        <p>
          <a href={company.phoneHref}>{company.phone}</a> ·{" "}
          <a href={`mailto:${company.email}`}>{company.email}</a>
        </p>
        <p>{company.address}</p>
        <Link className="button button-dark" href="/contact">
          Contact your travel expert
        </Link>
      </section>
    </article>
  );
}
