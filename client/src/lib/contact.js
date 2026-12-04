// Contact details. Email, phone, address, Instagram and Facebook saved in Dashboard > Site content
// take priority; these are used when a field is empty or still holds the sample value.
const DEFAULTS = {
  phone: '+2349037076305',
  email: 'itaiwo707@gmail.com',
  address: 'Ibadan, Nigeria',
  instagram: 'https://www.instagram.com/fun_photography_world/',
  tiktok: 'https://www.tiktok.com/@fun_photography_world1',
};

export function contactDetails(s) {
  const phone = (s.phone || DEFAULTS.phone).replace(/[^\d+]/g, '');
  const local = phone.replace(/^\+?234/, '0');
  return {
    phone,
    phoneLabel: local.replace(/^(0\d{3})(\d{3})(\d{4})$/, '$1 $2 $3'),
    whatsapp: `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '234')}`,
    email: !s.email || s.email.endsWith('@example.com') ? DEFAULTS.email : s.email,
    address: !s.address || s.address === 'Your city' ? DEFAULTS.address : s.address,
    instagram: s.instagram || DEFAULTS.instagram,
    tiktok: s.tiktok || DEFAULTS.tiktok,
    facebook: s.facebook || '', // the name is shown without a link until the page address is saved
  };
}
