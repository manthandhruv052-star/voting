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
    subject: "Your voting machine code",
    text: `${code}\nSchool, Red House, Blue House, Green House, Yellow House\nThis code works for 10 minutes. If you did not ask for it, ignore this email.`,
    html: `<p style="font-size:40px;font-weight:bold;letter-spacing:5px">${code}</p><p>School, Red House, Blue House, Green House, Yellow House</p><p>This code works for 10 minutes. If you did not ask for it, ignore this email.</p>`,
  });
  if (!result.accepted.length) throw new Error("Send failed");
}
