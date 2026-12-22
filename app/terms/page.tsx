import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export const metadata: Metadata = {
  title: "Terms of Service | Rotaract Club of SUSL",
  description:
    "Terms of Service governing use of the Rotaract Club of Sabaragamuwa University of Sri Lanka website and member portal.",
};

export default function TermsOfServicePage() {
  return (
    <div className="bg-gray-50 min-h-screen flex flex-col">
      <Navbar currentPage="" />

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-10 md:p-12">
          <p className="font-poppins text-xs font-semibold uppercase tracking-widest text-pink-600 mb-3">
            Legal
          </p>
          <h1 className="font-playfair font-bold text-3xl sm:text-4xl md:text-5xl text-gray-900 mb-4">
            Terms of Service
          </h1>
          <p className="font-poppins text-sm text-gray-500 mb-8 pb-6 border-b border-gray-100">
            Last updated: December 23, 2026
          </p>

          <div className="space-y-8 font-poppins text-sm sm:text-base text-gray-700 leading-relaxed">
            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                1. Acceptance of Terms
              </h2>
              <p>
                By accessing or using{" "}
                <a
                  href="https://rotaractsusl.org"
                  className="text-pink-600 font-medium hover:underline"
                >
                  https://rotaractsusl.org
                </a>
                , you agree to be bound by these Terms of Service and our{" "}
                <Link href="/privacy" className="text-pink-600 font-medium hover:underline">
                  Privacy Policy
                </Link>
                . If you do not agree with these terms, please refrain from using the
                website.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                2. Eligibility &amp; Member Accounts
              </h2>
              <p>
                The member portal is intended for students of Sabaragamuwa University
                of Sri Lanka and authorized members or officers of the Rotaract Club
                of SUSL. You agree to provide accurate registration information, keep
                your login credentials confidential, and notify the club promptly of any
                unauthorized access to your account.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                3. Acceptable Use
              </h2>
              <p className="mb-2">When using this platform, you agree not to:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Impersonate another member, officer, or entity.</li>
                <li>
                  Upload unlawful, offensive, infringing, or malicious files or
                  content.
                </li>
                <li>
                  Attempt to bypass authentication, access restricted administrative
                  areas, or disrupt the availability of the website.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                4. Intellectual Property &amp; Club Media
              </h2>
              <p>
                Unless otherwise credited, all website design, branding, event
                reports, digital magazines, and photography published on this site
                belong to the Rotaract Club of Sabaragamuwa University of Sri Lanka.
                Please obtain permission before republishing or using club media for
                external commercial purposes.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                5. Third-Party Links &amp; Services
              </h2>
              <p>
                This website may link to external platforms (such as social media
                profiles, embedded maps, or partner resources) and uses third-party
                services including Google Firebase Authentication, Cloudflare R2, and
                Vercel. We are not responsible for the content or practices of
                external websites we do not control.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                6. Changes to Terms &amp; Contact
              </h2>
              <p className="mb-3">
                We may update these Terms of Service periodically. Continued use of
                the website after updates are posted constitutes acceptance of the
                revised terms. For any questions, contact us at:
              </p>
              <div className="bg-pink-50/60 border border-pink-100 rounded-2xl p-5 space-y-1.5 text-sm">
                <p className="font-semibold text-gray-900">
                  Rotaract Club of Sabaragamuwa University of Sri Lanka
                </p>
                <p>Belihuloya, Sri Lanka</p>
                <p>
                  Email:{" "}
                  <a
                    href="mailto:info@rotaractsusl.org"
                    className="text-pink-600 font-medium hover:underline"
                  >
                    info@rotaractsusl.org
                  </a>{" "}
                  /{" "}
                  <a
                    href="mailto:rotaractsusl@gmail.com"
                    className="text-pink-600 font-medium hover:underline"
                  >
                    rotaractsusl@gmail.com
                  </a>
                </p>
              </div>
            </section>
          </div>

          <div className="mt-10 pt-6 border-t border-gray-100 flex flex-wrap items-center justify-between gap-4 text-sm font-poppins">
            <Link href="/" className="text-gray-500 hover:text-pink-600 transition-colors">
              &larr; Back to Home
            </Link>
            <Link href="/privacy" className="text-pink-600 font-semibold hover:underline">
              Privacy Policy &rarr;
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
