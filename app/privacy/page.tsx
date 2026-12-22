import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy | Rotaract Club of SUSL",
  description:
    "Privacy Policy describing how the Rotaract Club of Sabaragamuwa University of Sri Lanka collects, uses, and protects member information on rotaractsusl.org.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="bg-gray-50 min-h-screen flex flex-col">
      <Navbar currentPage="" />

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-10 md:p-12">
          <p className="font-poppins text-xs font-semibold uppercase tracking-widest text-pink-600 mb-3">
            Legal
          </p>
          <h1 className="font-playfair font-bold text-3xl sm:text-4xl md:text-5xl text-gray-900 mb-4">
            Privacy Policy
          </h1>
          <p className="font-poppins text-sm text-gray-500 mb-8 pb-6 border-b border-gray-100">
            Last updated: December 23, 2026
          </p>

          <div className="space-y-8 font-poppins text-sm sm:text-base text-gray-700 leading-relaxed">
            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                1. Introduction &amp; Scope
              </h2>
              <p>
                This Privacy Policy explains how the Rotaract Club of Sabaragamuwa
                University of Sri Lanka (&ldquo;Rotaract SUSL&rdquo;, &ldquo;we&rdquo;,
                &ldquo;our&rdquo;, or &ldquo;us&rdquo;) collects, uses, stores, and
                protects personal information when you visit{" "}
                <a
                  href="https://rotaractsusl.org"
                  className="text-pink-600 font-medium hover:underline"
                >
                  https://rotaractsusl.org
                </a>{" "}
                or use our member portal and related services.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                2. Information We Collect
              </h2>
              <ul className="list-disc pl-6 space-y-2">
                <li>
                  <strong>Membership Registration Details:</strong> Name, preferred
                  name, university email address, student ID, faculty, department,
                  contact number, date of birth, gender, NIC number, and residential
                  address submitted when applying to join the club.
                </li>
                <li>
                  <strong>Google Sign-In Information:</strong> When you sign in using
                  Google, we receive only your basic profile information — specifically
                  your email address, display name, and profile identifier — via
                  Firebase Authentication.
                </li>
                <li>
                  <strong>Club Activity &amp; Uploaded Content:</strong> Event
                  attendance records, organizing committee (OC) applications and
                  answers, recognition stars/leaderboard records, and profile or
                  project photos and documents uploaded through our platform.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                3. How We Use Your Information
              </h2>
              <ul className="list-disc pl-6 space-y-2">
                <li>Authenticating your account and verifying active club membership.</li>
                <li>
                  Managing club projects, event registrations, attendance tracking,
                  organizing committee calls, and member recognition stars.
                </li>
                <li>
                  Communicating important club updates, verification links, password
                  resets, and operational notices.
                </li>
                <li>
                  Maintaining accurate administrative records and showcasing approved
                  club projects, publications, and leadership.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                4. Google Sign-In &amp; Third-Party Services
              </h2>
              <p className="mb-3">
                Our Google Sign-In integration requests only standard identity and
                authentication scopes (<code>openid</code>, <code>email</code>, and{" "}
                <code>profile</code>). We do <strong>not</strong> request access to
                your Google Drive, Gmail, Calendar, Contacts, or any other private
                Google data.
              </p>
              <p>
                To operate this website securely and reliably, we use trusted
                third-party infrastructure providers:
              </p>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li>
                  <strong>Google Firebase (Authentication &amp; Cloud Firestore):</strong>{" "}
                  Handles user sign-in and stores membership, event, and application
                  records.
                </li>
                <li>
                  <strong>Cloudflare R2:</strong> Stores uploaded images, gallery
                  media, and digital magazine files.
                </li>
                <li>
                  <strong>Vercel:</strong> Hosts and delivers the website.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                5. Data Sharing &amp; Security
              </h2>
              <p>
                We never sell, rent, or trade your personal information to third
                parties. Non-public membership records are restricted to authorized
                Rotaract SUSL administrators and Executive Committee officers solely
                for legitimate club operations. We rely on encrypted HTTPS
                connections, Firebase Authentication, and role-based Firestore
                security rules to help safeguard your data.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                6. Data Retention, Access &amp; Deletion Requests
              </h2>
              <p>
                We retain your information for as long as your membership record is
                active or reasonably needed for club history and operational records.
                You may request to review, correct, or delete your account and
                personal data at any time by contacting us using the details below.
              </p>
            </section>

            <section>
              <h2 className="font-playfair font-bold text-xl sm:text-2xl text-gray-900 mb-3">
                7. Contact Us
              </h2>
              <p className="mb-3">
                If you have questions about this Privacy Policy or wish to submit a
                data access or deletion request, please contact:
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
            <Link href="/terms" className="text-pink-600 font-semibold hover:underline">
              Terms of Service &rarr;
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
