require('dotenv').config();
const { Resend } = require('resend');

async function diagnose() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('RESEND_API_KEY is missing');
    process.exit(1);
  }

  const resend = new Resend(apiKey);
  const sender = process.env.RESEND_FROM_EMAIL || 'SPR App <onboarding@resend.dev>';
  const recipient = process.env.TEST_RECIPIENT_EMAIL || process.env.OWNER_EMAIL || 'ferreranthonyjose@gmail.com';

  console.log('=== RESEND EMAIL DIAGNOSTIC ===');
  console.log('Sender:', sender);
  console.log('Recipient:', recipient);

  const { data, error } = await resend.emails.send({
    from: sender,
    to: [recipient],
    subject: 'SPR App - Email Delivery Test',
    html: `<p>Diagnostic test email sent at ${new Date().toISOString()}</p>`,
  });

  if (error) {
    console.error('SEND ERROR:', JSON.stringify(error, null, 2));
    process.exit(1);
  }

  console.log('SEND SUCCESS, ID:', data?.id);
  process.exit(0);
}

diagnose().catch((err) => {
  console.error(err);
  process.exit(1);
});
