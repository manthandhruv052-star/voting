import "server-only";
import nodemailer from "nodemailer";
export async function sendCode(to: string, code: string) {
  const user = process.env.GMAIL_USER;
  const smtp = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD },
    connectionTimeout: 9000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
  const result = await smtp.sendMail({
    from: user,
    to,
    subject: "School election sign-in",
    text: `Your school election code is ${code}. It expires in 10 minutes. Do not share this code. If you did not ask for it, ignore this message.`,
  });
  if (!result.accepted.length) throw new Error("Send failed");
}
