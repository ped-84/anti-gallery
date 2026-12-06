import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Lock,
  Plus,
  Edit3,
  Trash2,
  Search,
  Upload,
  Check,
  AlertCircle,
  Calendar,
  MapPin,
  Sparkles,
  Image as ImageIcon,
  Building2,
  RefreshCw,
  LogOut
} from 'lucide-react';
import { Gallery, Exhibition } from '../types/gallery';
import { toPersianDigits } from '../utils/persianUtils';
import {
  getGalleryDisplayNameEn,
  getExhibitionTitleEn,
  formatArtistNameEn,
  getExhibitionMediumEn,
  getNeighborhoodEn,
  parsePersianDateToGregorian,
  transliteratePersianToLatin
} from '../utils/englishUtils';
import { useLocale } from '../i18n/LocaleContext';
import { ClayDropdown } from './ClayDropdown';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  galleries: Gallery[];
  onGalleriesUpdated: (updatedList: Gallery[]) => void;
  isDarkMode?: boolean;
  adminEnabled?: boolean;
  serverRole?: string;
  isStandalone?: boolean;
}

const MEDIUM_OPTIONS = [
  { value: '', labelFa: 'تشخیص خودکار (متن، صفحه‌ی نمایشگاه، پوستر)', labelEn: 'Auto-detect (text, show page, poster)' },
  { value: 'نقاشی', labelFa: 'نقاشی', labelEn: 'Painting' },
  { value: 'نقاشی و مجسمه', labelFa: 'نقاشی و مجسمه', labelEn: 'Painting & Sculpture' },
  { value: 'نقاشی‌خط', labelFa: 'نقاشی‌خط', labelEn: 'Naghashikhat' },
  { value: 'سرامیک و حجم', labelFa: 'سرامیک و حجم', labelEn: 'Ceramics' },
  { value: 'تصویرسازی', labelFa: 'تصویرسازی', labelEn: 'Illustration' },
  { value: 'کاریکاتور و کارتون', labelFa: 'کاریکاتور و کارتون', labelEn: 'Cartoon & Caricature' },
  { value: 'کلاژ', labelFa: 'کلاژ', labelEn: 'Collage' },
  { value: 'زیورآلات و مجسمه پوشیدنی', labelFa: 'زیورآلات و مجسمه پوشیدنی', labelEn: 'Jewelry' },
  { value: 'عکاسی', labelFa: 'عکاسی', labelEn: 'Photography' },
  { value: 'مجسمه‌سازی و حجم', labelFa: 'مجسمه‌سازی و حجم', labelEn: 'Sculpture' },
  { value: 'خوشنویسی و خط', labelFa: 'خوشنویسی و خط', labelEn: 'Calligraphy' },
  { value: 'طراحی', labelFa: 'طراحی', labelEn: 'Drawing' },
  { value: 'چاپ دستی', labelFa: 'چاپ دستی', labelEn: 'Printmaking' },
  { value: 'چیدمان (اینستالیشن)', labelFa: 'چیدمان (اینستالیشن)', labelEn: 'Installation' },
  { value: 'هنر معاصر و چندرسانه‌ای', labelFa: 'هنر معاصر و چندرسانه‌ای', labelEn: 'Contemporary / Mixed Media' },
  { value: 'هنر الیاف و بافت', labelFa: 'هنر الیاف و بافت', labelEn: 'Textile Art' },
  { value: 'گنجینه موزه', labelFa: 'گنجینه موزه', labelEn: 'Museum Collection' },
  { value: 'هنرهای تجسمی', labelFa: 'هنرهای تجسمی (عمومی)', labelEn: 'Visual Arts (General)' }
];

const NEIGHBORHOOD_OPTIONS = [
  { value: 'نیاوران و شمال تهران', labelFa: 'نیاوران و شمال تهران', labelEn: 'Niavaran & North Tehran' },
  { value: 'الهیه و فرشته', labelFa: 'الهیه و فرشته', labelEn: 'Elahiyeh & Fereshteh' },
  { value: 'ونک، میرداماد و ظفر', labelFa: 'ونک، میرداماد و ظفر', labelEn: 'Vanak, Mirdamad & Zafar' },
  { value: 'بهشتی و مطهری', labelFa: 'بهشتی و مطهری', labelEn: 'Beheshti & Motahari' },
  { value: 'کریم‌خان و مرکز', labelFa: 'کریم‌خان و مرکز', labelEn: 'Karimkhan & Center' },
  { value: 'مرکز، انقلاب و امیرآباد', labelFa: 'مرکز، انقلاب و امیرآباد', labelEn: 'Enghelab & Amirabad' },
  { value: 'غرب تهران', labelFa: 'غرب تهران', labelEn: 'West Tehran' }
];

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  onClose,
  galleries,
  onGalleriesUpdated,
  isDarkMode = false,
  adminEnabled = true,
  serverRole = 'primary',
  isStandalone = false
}) => {
  const { isEn, dir } = useLocale();
  // Token state: persist in sessionStorage
  const [authToken, setAuthToken] = useState<string | null>(() => {
    return sessionStorage.getItem('artgasht_admin_token') || null;
  });

  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [editingGallery, setEditingGallery] = useState<Gallery | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    nameEn: '',
    title: '',
    titleEn: '',
    artist: '',
    artistEn: '',
    medium: '',
    openingDate: '',
    closingDate: '',
    neighborhood: 'کریم‌خان و مرکز',
    address: '',
    addressEn: '',
    phone: '',
    hours: '',
    closedDays: '',
    lat: '35.72',
    lng: '51.41',
    posterUrl: ''
  });

  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Filter galleries for admin search (declared unconditionally at top level per React Hook rules)
  const filteredGalleries = useMemo(() => {
    if (!searchQuery.trim()) return galleries.slice(0, 50);
    const q = searchQuery.toLowerCase();
    return galleries.filter((g) => {
      const name = (g.name || '').toLowerCase();
      const nameEn = getGalleryDisplayNameEn(g).toLowerCase();
      const artist = (g.activeExhibition?.artist || '').toLowerCase();
      const artistEn = formatArtistNameEn(g.activeExhibition?.artist, g.activeExhibition?.artistEn).toLowerCase();
      const title = (g.activeExhibition?.title || '').toLowerCase();
      const titleEn = getExhibitionTitleEn(g.activeExhibition).toLowerCase();
      return (
        name.includes(q) ||
        nameEn.includes(q) ||
        artist.includes(q) ||
        artistEn.includes(q) ||
        title.includes(q) ||
        titleEn.includes(q)
      );
    });
  }, [galleries, searchQuery]);

  // Handle ESC key to close modal (declared unconditionally at top level)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Login handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();

      if (res.ok && data.success && data.token) {
        sessionStorage.setItem('artgasht_admin_token', data.token);
        setAuthToken(data.token);
        setPassword('');
      } else {
        setLoginError(data.error || (isEn ? 'Invalid admin password' : 'رمز عبور مدیریت نادرست است'));
      }
    } catch (err: any) {
      setLoginError(
        isEn
          ? 'Could not connect to server. Please check server availability.'
          : 'ارتباط با سرور برقرار نشد. لطفاً از اتصال سرور مطمئن شوید.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('artgasht_admin_token');
    setAuthToken(null);
    setEditingGallery(null);
    setIsCreatingNew(false);
  };

  // Admin sessions expire on the server (12h). On 401, drop the token and show the login form again.
  const sessionExpired = (res: Response): boolean => {
    if (res.status !== 401) return false;
    handleLogout();
    setLoginError(isEn ? 'Admin session expired. Please sign in again.' : 'نشست مدیریت منقضی شد. لطفاً دوباره وارد شوید.');
    return true;
  };

  // Open Edit Form
  const startEdit = (gallery: Gallery) => {
    setEditingGallery(gallery);
    setIsCreatingNew(false);
    setStatusMessage(null);

    const ex = gallery.activeExhibition;
    setFormData({
      name: gallery.name || '',
      nameEn: gallery.nameEn || '',
      title: ex?.title || '',
      titleEn: ex?.titleEn || '',
      artist: ex?.artist || '',
      artistEn: ex?.artistEn || '',
      // Only a hand-picked medium shows here; detected ones stay on «تشخیص خودکار» so the detector keeps working
      medium: ex?.mediumSource && ex.mediumSource !== 'admin' ? '' : ex?.medium || '',
      openingDate: ex?.openingDate || '',
      closingDate: ex?.closingDate || '',
      neighborhood: gallery.neighborhoodFa || gallery.neighborhood || 'کریم‌خان و مرکز',
      address: gallery.addressFa || gallery.address || '',
      addressEn: gallery.addressEn || '',
      phone: gallery.phone || '',
      hours: gallery.hoursFa || gallery.hours || '',
      closedDays: gallery.closedDaysFa || '',
      lat: String(gallery.lat || '35.72'),
      lng: String(gallery.lng || '51.41'),
      posterUrl: ex?.poster || gallery.posterImage || ''
    });
  };

  // Open Create Form
  const startCreate = () => {
    setIsCreatingNew(true);
    setEditingGallery(null);
    setStatusMessage(null);
    setFormData({
      name: '',
      nameEn: '',
      title: '',
      titleEn: '',
      artist: '',
      artistEn: '',
      medium: '',
      openingDate: '',
      closingDate: '',
      neighborhood: 'کریم‌خان و مرکز',
      address: 'تهران، ',
      addressEn: 'Tehran, ',
      phone: '',
      hours: '',
      closedDays: '',
      lat: '35.72',
      lng: '51.41',
      posterUrl: ''
    });
  };

  // Image Upload Handler (reads file as Base64, sends to /api/admin/upload)
  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!authToken) {
      setStatusMessage({ text: isEn ? 'Please sign in first' : 'لطفاً ابتدا وارد شوید', isError: true });
      return;
    }

    setIsUploading(true);
    setStatusMessage(null);

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64Data = reader.result as string;
        const res = await fetch('/api/admin/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ filename: file.name, base64Data })
        });
        if (sessionExpired(res)) {
          setIsUploading(false);
          return;
        }
        const data = await res.json();
        if (res.ok && data.url) {
          setFormData((prev) => ({ ...prev, posterUrl: data.url }));
          setStatusMessage({
            text: isEn ? 'Poster image uploaded to server successfully' : 'تصویر پوستر با موفقیت روی سرور ذخیره شد'
          });
        } else {
          setStatusMessage({ text: data.error || (isEn ? 'Error uploading image' : 'خطا در آپلود تصویر'), isError: true });
        }
        setIsUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setStatusMessage({
        text: (isEn ? 'Error reading file: ' : 'خطا در پردازش فایل: ') + err.message,
        isError: true
      });
      setIsUploading(false);
    }
  };

  // Save changes (Create or Update)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;

    setStatusMessage(null);
    const parsedLat = parseFloat(formData.lat) || 35.72;
    const parsedLng = parseFloat(formData.lng) || 51.41;

    const exhibition: Exhibition = {
      title: formData.title || 'نمایشگاه گروهی',
      ...(formData.titleEn.trim() ? { titleEn: formData.titleEn.trim() } : {}),
      artist: formData.artist,
      ...(formData.artistEn.trim() ? { artistEn: formData.artistEn.trim() } : {}),
      ...(formData.medium ? { medium: formData.medium, mediumSource: 'admin' as const } : {}),
      openingDate: formData.openingDate,
      closingDate: formData.closingDate,
      poster: formData.posterUrl,
      posterSmall: formData.posterUrl
    };

    const payload: Partial<Gallery> = {
      name: formData.name,
      nameFa: formData.name,
      ...(formData.nameEn.trim() ? { nameEn: formData.nameEn.trim() } : {}),
      // ویرایش گالری شهر دیگر نباید آن را به تهران منتقل کند
      city: editingGallery?.city || 'tehran',
      cityFa: editingGallery?.cityFa || 'تهران',
      lat: parsedLat,
      lng: parsedLng,
      address: formData.address,
      addressFa: formData.address,
      ...(formData.addressEn.trim() ? { addressEn: formData.addressEn.trim() } : {}),
      phone: formData.phone,
      hours: formData.hours,
      hoursFa: formData.hours,
      closedDaysFa: formData.closedDays.trim(),
      // وب‌سایت و ایمیلی که از بلوک نشانیِ گالری‌اینفو جدا شده‌اند با ذخیره ماندگار می‌شوند
      ...(editingGallery?.website ? { website: editingGallery.website } : {}),
      ...(editingGallery?.email ? { email: editingGallery.email } : {}),
      neighborhood: formData.neighborhood,
      neighborhoodFa: formData.neighborhood,
      posterImage: formData.posterUrl,
      posterSmall: formData.posterUrl,
      activeExhibition: formData.title ? exhibition : null,
      sourceUrl: editingGallery?.sourceUrl || '#'
    };

    try {
      if (isCreatingNew) {
        const res = await fetch('/api/admin/galleries', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify(payload)
        });
        if (sessionExpired(res)) return;
        const created = await res.json();
        if (res.ok) {
          const updated = [created, ...galleries];
          onGalleriesUpdated(updated);
          setIsCreatingNew(false);
          setStatusMessage({
            text: isEn
              ? `Gallery "${getGalleryDisplayNameEn(created)}" added successfully`
              : `نگارخانه "${created.name}" با موفقیت اضافه شد`
          });
        } else {
          setStatusMessage({ text: created.error || (isEn ? 'Error creating gallery' : 'خطا در ثبت نگارخانه'), isError: true });
        }
      } else if (editingGallery) {
        const res = await fetch(`/api/admin/galleries/${editingGallery.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify(payload)
        });
        if (sessionExpired(res)) return;
        const updatedItem = await res.json();
        if (res.ok) {
          const updated = galleries.map((g) => (g.id === editingGallery.id ? updatedItem : g));
          onGalleriesUpdated(updated);
          setEditingGallery(null);
          setStatusMessage({
            text: isEn
              ? `Changes saved for "${getGalleryDisplayNameEn(updatedItem)}"`
              : `تغییرات نگارخانه "${updatedItem.name}" با موفقیت ذخیره شد`
          });
        } else {
          setStatusMessage({ text: updatedItem.error || (isEn ? 'Error updating gallery' : 'خطا در ویرایش نگارخانه'), isError: true });
        }
      }
    } catch (err: any) {
      setStatusMessage({
        text: (isEn ? 'Error saving data: ' : 'خطا در ذخیره داده‌ها: ') + err.message,
        isError: true
      });
    }
  };

  // Delete Gallery
  const handleDelete = async (id: number, name: string) => {
    if (!authToken) return;
    const confirmMsg = isEn
      ? `Are you sure you want to delete gallery "${name}"?`
      : `آیا از حذف نگارخانه "${name}" اطمینان دارید؟`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await fetch(`/api/admin/galleries/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (sessionExpired(res)) return;
      const data = await res.json();
      if (res.ok) {
        const updated = galleries.filter((g) => g.id !== id);
        onGalleriesUpdated(updated);
        setStatusMessage({ text: isEn ? `Gallery "${name}" deleted` : `نگارخانه "${name}" حذف شد` });
      } else {
        setStatusMessage({ text: data.error || (isEn ? 'Error deleting gallery' : 'خطا در حذف نگارخانه'), isError: true });
      }
    } catch (err: any) {
      setStatusMessage({
        text: (isEn ? 'Server error: ' : 'خطا در ارتباط با سرور: ') + err.message,
        isError: true
      });
    }
  };

  // Early return if modal is not open or admin is disabled (STRICTLY placed after all React hooks)
  if (!isOpen || !adminEnabled) return null;

  return (
    <div dir={dir} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="clay-card clay-base w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800 transition-all my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between shrink-0 bg-stone-50/50 dark:bg-stone-900/50 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl clay-button clay-orange text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 truncate">
                {isEn ? 'Gallery & Exhibition Admin Panel' : 'سامانه مدیریت نمایشگاه‌ها و گالری‌ها'}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {isEn
                  ? 'Manage local database records directly without rebuilding'
                  : 'ویرایش مستقیم پایگاه داده محلی بدون نیاز به بیلد یا کدنویسی مجدد'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {authToken && (
              <button
                onClick={handleLogout}
                title={isEn ? 'Sign out of admin' : 'خروج از حساب مدیریت'}
                className="clay-button clay-base px-2.5 py-1.5 text-xs text-stone-600 dark:text-stone-300 flex items-center gap-1.5 rounded-full cursor-pointer hover:text-red-500 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{isEn ? 'Sign Out' : 'خروج'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              title={isEn ? 'Close' : 'بستن پنجره'}
              aria-label={isEn ? 'Close' : 'بستن پنجره'}
              className="clay-button clay-base w-8 h-8 flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-100 rounded-full cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Status notification banner */}
        {statusMessage && (
          <div
            className={`px-5 py-2.5 text-xs font-bold flex items-center gap-2 ${
              statusMessage.isError
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-b border-rose-200 dark:border-rose-900'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-b border-emerald-200 dark:border-emerald-900'
            }`}
          >
            {statusMessage.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* Body Content */}
        <div className="p-5 overflow-y-auto flex-1 text-sm text-stone-800 dark:text-stone-200">
          {!authToken ? (
            /* Login Screen */
            <div className="max-w-md mx-auto py-10">
              <div className="text-center mb-6">
                <div className="w-14 h-14 mx-auto mb-3 rounded-2xl clay-button clay-softblue text-[#10335e] dark:text-[#cde0f3] flex items-center justify-center">
                  <Lock className="w-7 h-7 stroke-[2.2]" />
                </div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-1">
                  {isEn ? 'Sign In to Server Admin' : 'ورود به پنل مدیریت سرور'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {isEn ? (
                    <>
                      Enter the admin password configured in{' '}
                      <code className="font-ubuntu text-2xs bg-stone-200 dark:bg-stone-800 px-1.5 py-0.5 rounded">ADMIN_PASSWORD</code>:
                    </>
                  ) : (
                    <>
                      رمز عبور مدیریت تنظیم‌شده در متغیر محیطی{' '}
                      <code className="font-ubuntu text-2xs bg-stone-200 dark:bg-stone-800 px-1.5 py-0.5 rounded">ADMIN_PASSWORD</code> را وارد کنید:
                    </>
                  )}
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                    {isEn ? 'Admin Password:' : 'رمز عبور مدیریت:'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isEn ? 'Password...' : 'رمز عبور...'}
                    autoFocus
                    required
                    className="clay-input w-full px-4 py-2.5 rounded-xl text-sm bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {loginError && (
                  <div className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="clay-button clay-orange text-white w-full py-2.5 rounded-full font-bold text-sm cursor-pointer active:scale-98 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {isLoggingIn ? <RefreshCw className="w-4 h-4 animate-spin shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
                  <span>{isEn ? 'Sign In' : 'ورود به سامانه'}</span>
                </button>
              </form>
            </div>
          ) : editingGallery || isCreatingNew ? (
            /* Create / Edit Form */
            <form onSubmit={handleSave} className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800 gap-2">
                <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-2 min-w-0 truncate">
                  <Edit3 className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="truncate">
                    {isCreatingNew
                      ? (isEn ? 'Add New Gallery & Exhibition' : 'افزودن نمایشگاه و نگارخانه جدید')
                      : (isEn ? `Edit Gallery: ${formData.nameEn || formData.name}` : `ویرایش نگارخانه: ${formData.name}`)}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditingGallery(null);
                    setIsCreatingNew(false);
                  }}
                  className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isEn ? 'Cancel & Back' : 'انصراف و بازگشت'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Gallery Name */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Gallery Name (Persian / Primary): *' : 'نام نگارخانه: *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder={isEn ? 'e.g., Assar Art Gallery' : 'مثال: گالری اثر'}
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Gallery Name (EN) */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Gallery Name (English):' : 'نام انگلیسی نگارخانه:'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.nameEn}
                    onChange={(e) => setFormData({ ...formData, nameEn: e.target.value })}
                    placeholder="Assar Art Gallery"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                  />
                </div>

                {/* Exhibition Title */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Current Exhibition Title (FA):' : 'عنوان نمایشگاه جاری:'}
                  </label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder={isEn ? 'Persian title...' : 'مثال: بازتاب سکوت'}
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Exhibition Title (EN) */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Current Exhibition Title (EN):' : 'عنوان انگلیسی نمایشگاه:'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.titleEn}
                    onChange={(e) => setFormData({ ...formData, titleEn: e.target.value })}
                    placeholder="Reflection of Silence"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                  />
                </div>

                {/* Artist Name */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Artist / Curator (FA):' : 'نام هنرمند / کیوریتور:'}
                  </label>
                  <input
                    type="text"
                    value={formData.artist}
                    onChange={(e) => setFormData({ ...formData, artist: e.target.value })}
                    placeholder={isEn ? 'Persian artist name...' : 'مثال: سهراب سپهری'}
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Artist Name (EN) */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Artist / Curator (EN):' : 'نام انگلیسی هنرمند:'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.artistEn}
                    onChange={(e) => setFormData({ ...formData, artistEn: e.target.value })}
                    placeholder="Sohrab Sepehri"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                  />
                </div>

                {/* Medium (ClayDropdown mandatory) */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Medium / Discipline:' : 'مدیوم / تکنیک اثر:'}
                  </label>
                  <ClayDropdown
                    value={formData.medium}
                    options={MEDIUM_OPTIONS.map((m) => ({
                      value: m.value,
                      label: isEn ? m.labelEn : m.labelFa
                    }))}
                    onChange={(val) => setFormData({ ...formData, medium: val })}
                    className="w-full"
                  />
                </div>

                {/* Opening Date */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Opening Date (Jalali string):' : 'تاریخ افتتاحیه:'}
                  </label>
                  <input
                    type="text"
                    value={formData.openingDate}
                    onChange={(e) => setFormData({ ...formData, openingDate: e.target.value })}
                    placeholder="مثال: جمعه ۱۵ آبان ۱۴۰۵"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Closing Date */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Closing Date (Jalali string):' : 'تاریخ اختتامیه:'}
                  </label>
                  <input
                    type="text"
                    value={formData.closingDate}
                    onChange={(e) => setFormData({ ...formData, closingDate: e.target.value })}
                    placeholder="مثال: دوشنبه ۲۵ آبان ۱۴۰۵"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Neighborhood (ClayDropdown mandatory) */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Tehran District (7 Districts):' : 'محله تهران (۷ منطقه رسمی):'}
                  </label>
                  <ClayDropdown
                    value={formData.neighborhood}
                    options={NEIGHBORHOOD_OPTIONS.map((n) => ({
                      value: n.value,
                      label: isEn ? n.labelEn : n.labelFa
                    }))}
                    onChange={(val) => setFormData({ ...formData, neighborhood: val })}
                    className="w-full"
                  />
                </div>

                {/* Contact Phone */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Contact Phone:' : 'تلفن تماس نگارخانه:'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="02188821424"
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                  />
                </div>

                {/* Visiting Hours */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Visiting Hours:' : 'ساعات بازدید:'}
                  </label>
                  <input
                    type="text"
                    value={formData.hours}
                    onChange={(e) => setFormData({ ...formData, hours: e.target.value })}
                    placeholder={isEn ? '16:00 - 20:00 or ۱۶ الی ۲۰' : 'مثال: ۱۶ الی ۲۰'}
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Closed days */}
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Closed Days (Persian, as the gallery states it):' : 'روزهای تعطیل:'}
                  </label>
                  <input
                    type="text"
                    value={formData.closedDays}
                    onChange={(e) => setFormData({ ...formData, closedDays: e.target.value })}
                    placeholder={isEn ? 'e.g. شنبه‌ها و یکشنبه‌ها · ندارد' : 'مثال: شنبه‌ها و یکشنبه‌ها · ندارد · جمعه‌ها به جز گشایش‌ها'}
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                {/* Lat & Lng */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                      {isEn ? 'Latitude (Lat):' : 'عرض جغرافیایی (Lat):'}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.lat}
                      onChange={(e) => setFormData({ ...formData, lat: e.target.value })}
                      placeholder="35.72"
                      className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                      {isEn ? 'Longitude (Lng):' : 'طول جغرافیایی (Lng):'}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.lng}
                      onChange={(e) => setFormData({ ...formData, lng: e.target.value })}
                      placeholder="51.41"
                      className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                    />
                  </div>
                </div>
              </div>

              {/* Full Address (FA + EN) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Full Address (FA):' : 'نشانی کامل نگارخانه:'}
                  </label>
                  <textarea
                    rows={2}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="تهران، خیابان کریمخان زند، خیابان خردمند جنوبی..."
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                    {isEn ? 'Full Address (EN):' : 'نشانی کامل انگلیسی:'}
                  </label>
                  <textarea
                    rows={2}
                    dir="ltr"
                    value={formData.addressEn}
                    onChange={(e) => setFormData({ ...formData, addressEn: e.target.value })}
                    placeholder="Tehran, Karimkhan Zand Ave., S. Kheradmand St..."
                    className="clay-input w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 resize-none font-ubuntu"
                  />
                </div>
              </div>

              {/* Poster Image File Upload */}
              <div className="clay-card clay-base p-4 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {isEn
                        ? 'Exhibition Poster (Upload to local server):'
                        : 'پوستر نمایشگاه (آپلود فایل به سرور محلی):'}
                    </span>
                  </label>
                  {isUploading && (
                    <span className="text-xs text-amber-600 flex items-center gap-1 whitespace-nowrap">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      {isEn ? 'Uploading…' : 'در حال ذخیره روی سرور...'}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-24 h-24 rounded-xl border-2 border-dashed border-stone-300 dark:border-stone-700 flex items-center justify-center overflow-hidden shrink-0 bg-stone-100 dark:bg-stone-900">
                    {formData.posterUrl ? (
                      <img src={formData.posterUrl} alt={isEn ? 'Poster' : 'پوستر'} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-stone-400" />
                    )}
                  </div>
                  <div className="flex-1 w-full space-y-2">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileChange}
                      className="block w-full text-xs text-stone-500 file:me-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-500 file:text-white hover:file:bg-amber-600 cursor-pointer"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.posterUrl}
                      onChange={(e) => setFormData({ ...formData, posterUrl: e.target.value })}
                      placeholder={
                        isEn
                          ? 'Or direct image URL (e.g., /uploads/poster_123.jpg)'
                          : 'یا آدرس مستقیم تصویر (مثلاً /uploads/poster_123.jpg)'
                      }
                      className="clay-input w-full px-3 py-1.5 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 font-ubuntu"
                    />
                  </div>
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => {
                    setEditingGallery(null);
                    setIsCreatingNew(false);
                  }}
                  className="clay-button clay-base px-4 py-2 text-xs font-bold text-stone-600 dark:text-stone-300 rounded-full cursor-pointer whitespace-nowrap"
                >
                  {isEn ? 'Cancel' : 'انصراف'}
                </button>
                <button
                  type="submit"
                  className="clay-button clay-orange text-white px-6 py-2 text-xs font-bold rounded-full cursor-pointer active:scale-95 transition-all shadow-md whitespace-nowrap"
                >
                  {isEn ? 'Save Changes to Server DB' : 'ذخیره تغییرات در دیتابیس سرور'}
                </button>
              </div>
            </form>
          ) : (
            /* Gallery & Exhibition List Manager */
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-stone-400 absolute start-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isEn ? 'Search galleries or artists...' : 'جستجو در نگارخانه‌ها یا هنرمندان...'}
                    className="clay-input w-full ps-9 pe-3 py-2 rounded-xl text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
                  />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  <span className="text-xs text-stone-500 font-medium whitespace-nowrap">
                    {isEn ? `Total galleries: ${galleries.length}` : `مجموع گالری‌ها: ${toPersianDigits(galleries.length)}`}
                  </span>
                  <button
                    onClick={startCreate}
                    className="clay-button clay-orange text-white px-3 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-xs whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
                    <span>{isEn ? 'Add Exhibition' : 'افزودن نمایشگاه جدید'}</span>
                  </button>
                </div>
              </div>

              {/* Galleries Table / List */}
              <div className="space-y-2 max-h-[55vh] overflow-y-auto pe-1">
                {filteredGalleries.map((gallery) => {
                  const ex = gallery.activeExhibition;
                  const gName = isEn ? getGalleryDisplayNameEn(gallery) : gallery.name;
                  const exTitle = ex ? (isEn ? getExhibitionTitleEn(ex) : ex.title) : '';
                  const exArtist = ex ? (isEn ? formatArtistNameEn(ex.artist, ex.artistEn) : ex.artist) : '';
                  const mediumBadge = ex
                    ? (isEn
                        ? getExhibitionMediumEn(ex.title, ex.artist, ex.type, ex.eventId, ex.medium, ex.mediumEn)
                        : (ex.medium || 'نمایشگاه فعال'))
                    : '';
                  return (
                    <div
                      key={gallery.id}
                      className="clay-card clay-base p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border border-stone-200/60 dark:border-stone-800/60 hover:border-amber-400/50 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-stone-200 dark:bg-stone-800 flex items-center justify-center">
                          {ex?.poster || gallery.posterImage ? (
                            <img
                              src={ex?.poster || gallery.posterImage}
                              alt={gName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Building2 className="w-6 h-6 text-stone-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-xs sm:text-sm text-stone-900 dark:text-stone-100 truncate">
                              {gName}
                            </h4>
                            {ex?.title && (
                              <span className="text-2xs bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
                                {mediumBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                            {ex?.title
                              ? (isEn
                                  ? `"${exTitle}" by ${exArtist || 'Artist'}`
                                  : `«${exTitle}» اثر ${exArtist || 'هنرمند'}`)
                              : (isEn ? 'No active exhibition recorded' : 'بدون نمایشگاه جاری ثبت‌شده')}
                          </p>
                          <div className="flex items-center gap-3 text-2xs text-stone-400 mt-1">
                            <span>
                              {isEn
                                ? getNeighborhoodEn(gallery.neighborhood, gallery.neighborhoodFa)
                                : (gallery.neighborhoodFa || gallery.neighborhood || 'تهران')}
                            </span>
                            {ex?.openingDate && (
                              <span>
                                ·{' '}
                                {isEn
                                  ? `Opens: ${
                                      parsePersianDateToGregorian(ex.openingDate)?.formattedWithWeekday ||
                                      transliteratePersianToLatin(ex.openingDate)
                                    }`
                                  : `افتتاحیه: ${toPersianDigits(ex.openingDate)}`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <button
                          onClick={() => startEdit(gallery)}
                          title={isEn ? 'Edit' : 'ویرایش'}
                          className="clay-button clay-base px-2.5 py-1.5 rounded-full text-xs font-bold text-[#3D5B99] dark:text-[#A3C2E4] flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          <span>{isEn ? 'Edit' : 'ویرایش'}</span>
                        </button>
                        <button
                          onClick={() => handleDelete(gallery.id, gName)}
                          title={isEn ? 'Delete' : 'حذف'}
                          aria-label={isEn ? 'Delete' : 'حذف'}
                          className="clay-button clay-base px-2 py-1.5 rounded-full text-xs text-rose-500 hover:text-rose-700 flex items-center cursor-pointer active:scale-95"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
