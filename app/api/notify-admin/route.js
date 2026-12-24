import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "../../../lib/firebaseAdmin";

function buildMessage({ type, data, payload }) {
  if (type === "relief_request") {
    const { schoolName, district, contactPerson, contactNumber } = data || {};
    return [
      "New Relief Request",
      `School: ${schoolName || "N/A"}`,
      `District: ${district || "N/A"}`,
      `Contact: ${contactPerson || "N/A"}`,
      `Phone: ${contactNumber || "N/A"}`,
    ].join("\n");
  }

  if (type === "donation_offer") {
    const { donorName, district, itemsOffered, contactNumber, paymentSlip } = data || {};
    return [
      "New Donation Offer",
      `Donor: ${donorName || "N/A"}`,
      `District: ${district || "N/A"}`,
      `Items: ${itemsOffered || (paymentSlip ? "Money Donation (Slip)" : "Mixed Items")}`,
      `Phone: ${contactNumber || "N/A"}`,
    ].join("\n");
  }

  if (type === "contact_message") {
    const { name, email, subject, message } = data || {};
    return [
      "New Contact Message",
      `Name: ${name || "N/A"}`,
      `Email: ${email || "N/A"}`,
      `Subject: ${subject || "N/A"}`,
      "Message:",
      message || "N/A",
    ].join("\n");
  }

  return [
    "New Member Joined",
    `Name: ${payload.fullName || "N/A"}`,
    `Email: ${payload.email || "N/A"}`,
    `Faculty: ${payload.faculty || "N/A"}`,
    `Department: ${payload.department || "N/A"}`,
    payload.contact ? `Contact: ${payload.contact}` : null,
  ].filter(Boolean).join("\n");
}

export async function POST(request) {
  try {
    const body = await request.json();
    let { type, data, provider, fullName, email, contact, faculty, department } = body;

    const isMembershipRequest = !type || type === "membership";

    // Membership notification requires an email to resolve pending request details.
    if (isMembershipRequest && !email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    // Resolve membership details from users (or pendingRequests fallback)
    if (isMembershipRequest && email) {
      try {
        const db = getAdminDb();
        const usersSnap = await db.collection("users").where("email", "==", email).limit(1).get();

        if (!usersSnap.empty) {
          const userData = usersSnap.docs[0].data();
          if (!fullName) fullName = userData.fullName || `${userData.firstName || ''} ${userData.lastName || ''}`.trim();
          if (!contact) contact = userData.whatsapp || userData.mobileNumber;
          if (!faculty) faculty = userData.faculty;
          if (!department) department = userData.department;
        } else {
          const pendingSnap = await db.collection("pendingRequests").where("email", "==", email).limit(1).get();
          if (!pendingSnap.empty) {
            const pendingData = pendingSnap.docs[0].data();
            if (!fullName) fullName = pendingData.fullName || `${pendingData.firstName || ''} ${pendingData.lastName || ''}`.trim();
            if (!contact) contact = pendingData.whatsapp || pendingData.mobileNumber;
            if (!faculty) faculty = pendingData.faculty;
            if (!department) department = pendingData.department;
          }
        }
      } catch (dbError) {
        console.error("Failed to fetch user details from Firestore:", dbError);
      }
    }

    // Ensure membership notifications are sent only after email verification.
    if (isMembershipRequest && email) {
      try {
        const auth = getAdminAuth();
        const userRecord = await auth.getUserByEmail(email);
        if (!userRecord.emailVerified) {
          return NextResponse.json(
            { error: "Email is not verified yet" },
            { status: 400 }
          );
        }
      } catch (authError) {
        console.error("Failed to verify auth user:", authError);
        return NextResponse.json(
          { error: "Unable to verify user email status" },
          { status: 400 }
        );
      }
    }

    // --- CONFIGURATION ---
    let TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
    let TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";

    try {
      const db = getAdminDb();
      const secureDoc = await db.collection("adminSettings").doc("secure").get();

      if (secureDoc.exists) {
        const secure = secureDoc.data();
        if (secure.telegramBotToken) TELEGRAM_BOT_TOKEN = secure.telegramBotToken;
        if (secure.telegramChatId) TELEGRAM_CHAT_ID = secure.telegramChatId;
      }
    } catch (dbError) {
      console.warn("Failed to fetch admin settings from Firestore (using env fallback):", dbError.message);
    }

    const message = buildMessage({
      type,
      data,
      payload: { fullName, email, contact, faculty, department },
    });

    const results = [];

    // --- VALIDATION FOR EXPLICIT PROVIDER ---
    if (provider === "telegram" && (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID)) {
      return NextResponse.json({ error: "Telegram configuration missing", details: "Check Bot Token and Chat ID" }, { status: 400 });
    }

    // --- Telegram Notification ---
    if ((!provider || provider === "telegram") && TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
      const telegramUrl = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
      const telegramPromise = fetch(telegramUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text: message,
          parse_mode: "Markdown",
        }),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`Telegram Error: ${await res.text()}`);
        return "Telegram sent";
      });

      results.push(telegramPromise);
    }

    if (results.length === 0) {
      return NextResponse.json({
        error: "No notification providers configured",
        details: "Please configure Telegram in Admin Settings.",
      }, { status: 400 });
    }

    const outcomes = await Promise.allSettled(results);
    const serializedOutcomes = outcomes.map((o) => {
      if (o.status === "fulfilled") return { status: "fulfilled", value: o.value };
      return { status: "rejected", reason: o.reason?.message || String(o.reason) };
    });

    const failed = serializedOutcomes.filter((r) => r.status === "rejected");

    if (failed.length > 0) {
      const errors = failed.map((r) => r.reason);
      if (failed.length === serializedOutcomes.length) {
        return NextResponse.json({ error: errors[0] || "Failed to notify", details: errors.join(", "), results: serializedOutcomes }, { status: 500 });
      }
      return NextResponse.json({ message: "Notification sent (partial failure)", errors, results: serializedOutcomes }, { status: 200 });
    }

    return NextResponse.json({ message: "Notification sent successfully", results: serializedOutcomes });
  } catch (error) {
    console.error("Error sending notification:", error);
    return NextResponse.json({ error: "Internal Server Error", details: error.message }, { status: 500 });
  }
}
