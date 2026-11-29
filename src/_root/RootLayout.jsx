import { Outlet } from "react-router-dom";

const RootLayout = () => {
  return (
    <div className="h-dvh w-full overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      <Outlet />
    </div>
  );
};

export default RootLayout;
