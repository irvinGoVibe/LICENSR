const issuerName = document.getElementById('issuer-name');
const sealIssuerName = document.getElementById('seal-issuer-name');
const certificateId = document.getElementById('certificate-id');
const badgeCertificateId = document.getElementById('badge-certificate-id');

issuerName.addEventListener('input', () => {
  sealIssuerName.textContent = issuerName.textContent.trim();
});
// The compact badge on narrow screens shows the same verification ID as the certificate.
certificateId.addEventListener('input', () => {
  badgeCertificateId.textContent = certificateId.textContent.trim();
});
