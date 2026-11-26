import type { Technician } from '@/types/technician';
export function technicianPopup(technician: Technician) {
  const popup = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = technician.name;
  const location = document.createElement('p');
  location.textContent = technician.location;
  const specialties = document.createElement('p');
  specialties.textContent = technician.specialties.join(' · ');
  popup.append(title, location, specialties);
  if (technician.coordinates) {
    const coords = encodeURIComponent(technician.coordinates.join(','));
    const link = document.createElement('a');
    link.href = 'https://www.google.com/maps/dir/?api=1&destination=' + coords;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Ver rota no Google Maps';
    popup.append(link);
  }
  return popup;
}
