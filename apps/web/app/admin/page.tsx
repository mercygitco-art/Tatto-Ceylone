import AdminGalleryManager from "@/app/ui/admin-gallery-manager";

export const metadata = {
  title: "Gallery Admin — Tattoo Ceylon",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <AdminGalleryManager />
  );
}
