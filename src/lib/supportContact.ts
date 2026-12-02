export const supportPhone = {
  display: '(47) 99230-7367',
  tel: 'tel:+5547992307367',
  whatsapp: 'https://wa.me/5547992307367',
};

export function whatsappDraft(subject: string, message: string) {
  return supportPhone.whatsapp + '?text=' + encodeURIComponent(subject + '\n\n' + message);
}
