import { Outlet } from "react-router-dom";

function App() {
  return (
    <div className="min-h-dvh w-full bg-[var(--bg-app)] text-[var(--text-primary)] overflow-x-hidden transition-colors duration-200">
      <main className="w-full min-h-dvh overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}

export default App;
