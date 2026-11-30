import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import "./ProjectsPage.css";
import usePixelLogo from "../components/usePixelLogo";
import searchIcon from "../assets/icons/search.svg";
import { useProject } from "../context/projectContextValue";
import { useLeafNavigate } from "../context/leafTransitionValue";
import useApi from "../api/useApi";
import { deleteTrashedProjects, isTrashed, projectMatchesView } from "../utils/projectViews";
import IsoWorld from "../features/landing3d/IsoWorld";
import ProjectCard from "../components/ProjectCard";
import ProjectRibbon from "../components/ProjectRibbon";
import NewProjectModal from "../components/NewProjectModal";
import UserAvatar from "../components/UserAvatar";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import Modal from "../components/ui/Modal";
import Spinner from "../components/ui/Spinner";
import { useToast } from "../components/ui/ToastContext";
import CassieSwimmer from "../components/CassieSwimmer";
import { DEMO_PAST_PROJECTS } from "../demo";

// icon: simple line drawings (24 x 24, drawn in the text color), the same style as the landing page icons
const views = [
  { id: "all", label: "All Projects", icon: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /> },
  { id: "recent", label: "Recents", icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
  { id: "favorites", label: "Favorites", icon: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" /> },
  { id: "archives", label: "Archives", icon: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></> },
  { id: "trash", label: "Trash", icon: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /> },
];

const emptyViews = {
  all: ["leaf", "No active projects", "Create a project or restore one from Archives or Trash."],
  recent: ["clock", "Nothing from the last 7 days", "Projects you work on this week show up here."],
  favorites: ["star", "No favorites yet", "Choose Favorite from a project's menu to find it here."],
  archives: ["box", "No archived projects", "Archive a project from its menu to keep it here."],
  trash: ["trash", "Trash is empty", "Projects moved to trash can be restored here."],
};

// Built from the Figma "Projects/Archive Page" (section 2, node 640:529)
function ProjectsPage() {
  const pixelLogo = usePixelLogo(19);
  const leafNavigate = useLeafNavigate();
  const api = useApi();
  const toast = useToast();
  const { openProject } = useProject();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState("ribbon");

  // What we got from the backend
  const [realProjects, setProjects] = useState([]);
  const [pastProjects, setPastProjects] = useState(DEMO_PAST_PROJECTS);   // demo: older projects, kept in the browser
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Bulk deletion only runs after the user confirms the Trash dialog.
  const [creatingNew, setCreatingNew] = useState(false);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [updating, setUpdating] = useState(new Set());
  const [deleting, setDeleting] = useState(false);

  // Each load gets a number, so if Retry is clicked twice only the newest answer is used.
  // (The page starts with loading = true, so this only sets state once the answer arrives.)
  const loadCount = useRef(0);

  // Line the sidebar's buttons up with the first row of project cards, wherever the title and search end up
  // (they move as the window changes size). The sidebar reads --cards-top in ProjectsPage.css.
  const bodyRef = useRef(null);
  const contentRef = useRef(null);
  useEffect(() => {
    const body = bodyRef.current;
    const content = contentRef.current;
    if (layout !== "grid" || !body || !content) return undefined;
    function lineUp() {
      const grid = content.querySelector(".projects-grid");
      const gridPadding = grid ? parseFloat(getComputedStyle(grid).paddingTop) : 0;
      const contentPadding = parseFloat(getComputedStyle(content).paddingTop) || 0;   // room for the soft fade at the top
      const top = content.getBoundingClientRect().top - body.getBoundingClientRect().top + contentPadding + gridPadding;
      body.style.setProperty("--cards-top", `${top}px`);
    }
    lineUp();
    const observer = new ResizeObserver(lineUp);
    observer.observe(body);
    if (content.previousElementSibling) observer.observe(content.previousElementSibling);   // the title and search row
    return () => observer.disconnect();
  }, [layout, loading]);

  const loadProjects = useCallback(() => {
    const thisLoad = ++loadCount.current;
    api
      .listProjects()
      .then((result) => thisLoad === loadCount.current && setProjects(result.projects))
      .catch((err) => thisLoad === loadCount.current && setError(err))
      .finally(() => thisLoad === loadCount.current && setLoading(false));
  }, [api]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  function retry() {
    setLoading(true);
    setError(null);
    loadProjects();
  }

  const edited = (p) => p.updated_at ?? p.created_at ?? 0;
  const projects = [...realProjects, ...pastProjects].sort((a, b) => edited(b) - edited(a));   // newest first
  const view = views.find((v) => v.id === searchParams.get("view")) ?? views[0];
  const query = search.trim().toLowerCase();
  const trashedProjects = projects.filter(isTrashed);
  const shown = projects.filter((p) => projectMatchesView(p, view.id) && p.name.toLowerCase().includes(query));

  function chooseView(id) {
    setSearchParams(id === "all" ? {} : { view: id });
  }

  function handleNewProject() {
    setCreatingNew(true);
  }

  // From the New Project pop-up: create the project, then open its AI Studio. The picked files go along
  // and upload there with the first prompt (several are joined into one source).
  // "Edit my own clip": upload the video into the Editor first, then open the Editor.
  // If the upload fails, the project made on the first try is reused when you press the button again.
  const pendingOwnClip = useRef(null);
  async function createProject(name, files = [], mode = "studio") {
    if (mode === "editor") {
      const created = pendingOwnClip.current ?? await api.createProject(name);
      pendingOwnClip.current = created;
      await api.uploadEditorClip(created.id, files[0]);
      pendingOwnClip.current = null;
      openProject(created);
      leafNavigate(`/projects/${created.id}/editor`);
      return;
    }
    const created = await api.createProject(name);
    openProject(created);
    leafNavigate(`/projects/${created.id}/studio`, { state: files.length ? { files } : undefined, ready: import("./StudioPage") });
  }

  function handleOpen(project) {
    if (project.past) return;   // a demo past project has nothing behind it
    openProject(project);
    leafNavigate(`/projects/${project.id}/studio`, { ready: import("./StudioPage") });
  }

  async function handleUpdate(project, changes) {
    if (project.past) {   // demo past projects change only here
      const trashedAt = changes.trashed === true ? { trashed_at: Date.now() / 1000 } : {};
      setPastProjects((list) => list.map((p) => p.id === project.id ? { ...p, ...changes, ...trashedAt } : p));
      if (changes.trashed === true) toast.show(`Moved "${project.name}" to trash`);
      if (changes.trashed === false) toast.show(`Restored "${project.name}"`);
      return;
    }
    setUpdating((ids) => new Set(ids).add(project.id));
    // Discard any older list response so it cannot overwrite this mutation.
    ++loadCount.current;
    try {
      const updated = await api.updateProject(project.id, changes);
      setProjects((list) => list.map((p) => p.id === updated.id ? updated : p));
      if (changes.trashed === true) toast.show(`Moved "${project.name}" to trash`);
      if (changes.trashed === false) toast.show(`Restored "${project.name}"`);
    } catch (err) {
      toast.show(err.message, "error");
    } finally {
      setUpdating((ids) => { const next = new Set(ids); next.delete(project.id); return next; });
    }
  }

  async function confirmEmptyTrash() {
    setDeleting(true);
    // Use the existing owner-checked delete endpoint; retain projects that fail.
    setPastProjects((list) => list.filter((p) => !isTrashed(p)));
    const { removed, failures } = await deleteTrashedProjects(trashedProjects.filter((p) => !p.past), api.deleteProject);
    setProjects((list) => list.filter((p) => !removed.has(p.id)));
    if (removed.size) toast.show(`Permanently deleted ${removed.size} project${removed.size === 1 ? "" : "s"}`);
    if (failures.length) toast.show(`Some projects could not be deleted. ${failures.join(" ")}`, "error");
    setDeleting(false);
    setEmptyTrashOpen(false);
  }

  // Loading, errors and empty states stay specific to the selected view.
  function renderContent() {
    if (loading) {
      return (
        <div className="projects-state">
          <Spinner size={48} label="Loading your projects" />
        </div>
      );
    }
    if (error) {
      return (
        <div className="projects-state">
          <div className="projects-error wood-panel" role="alert">
            <h2>Couldn't load your projects</h2>
            <p>{error.message}</p>
            <Button variant="primary" size="sm" onClick={retry}>Retry</Button>
          </div>
        </div>
      );
    }
    if (projects.length === 0 && view.id === "all") {
      return (
        <EmptyState
          icon="leaf"
          title="No projects yet"
          text="Upload a video and Cascade will find the best clips for you."
          action={{ label: "Create your first project", onClick: handleNewProject }}
        />
      );
    }
    if (shown.length === 0) {
      return query ? (
        <EmptyState icon="search" title={`No projects match "${search.trim()}"`} text="Try a different name." />
      ) : (
        <EmptyState icon={emptyViews[view.id][0]} title={emptyViews[view.id][1]} text={emptyViews[view.id][2]} />
      );
    }
    if (layout === "ribbon") return <ProjectRibbon key={`${view.id}:${query}`} projects={shown} onOpen={handleOpen} onUpdate={handleUpdate} updating={updating} deleting={deleting} />;
    return (
      <div className="projects-grid">
        {shown.map((project) => (
          <ProjectCard key={project.id} project={project} onOpen={handleOpen} onUpdate={handleUpdate} busy={deleting || updating.has(project.id)} />
        ))}
        {view.id !== "trash" && <button type="button" className="project-card-new" onClick={handleNewProject}>
          <span className="project-card-new-plus" aria-hidden="true">+</span>
          <span className="project-card-new-title">New Project</span>
          <span className="project-card-new-text">Upload a video to get started</span>
        </button>}
      </div>
    );
  }

  function renderFilters() {
    return views.map((v) => (
      <button
        key={v.id}
        type="button"
        className={`projects-filter${v.id === view.id ? " active" : ""}`}
        aria-current={v.id === view.id ? "page" : undefined}
        onClick={() => chooseView(v.id)}
      >
        <svg className="projects-filter-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{v.icon}</svg>
        {v.label}
      </button>
    ));
  }

  return (
    <div className="projects">
      <IsoWorld framing="underwater" />
      {/* Green top bar */}
      <header className="projects-bar">
        <Link to="/" className="projects-brand" title="Back to the home page">
          <img src={pixelLogo} alt="" className="projects-leaf" />
          <span>Cascade</span>
        </Link>
        <div className="projects-bar-right">
          {/* "Discover" is a placeholder: it looks like a link but doesn't go anywhere yet */}
          <nav className="projects-nav" aria-label="Site">
            <Link to="/how-it-works" className="projects-nav-link" onClick={(event) => {
              event.preventDefault();
              leafNavigate("/how-it-works", { style: "rise", ready: import("./HowItWorksPage") });
            }}>How it works</Link>
            <button type="button" className="projects-nav-link" title="Coming soon">Discover</button>
          </nav>
          <UserAvatar />
        </div>
      </header>

      <div className={`projects-body${layout === "ribbon" ? " projects-body-ribbon" : ""}`} ref={bodyRef}>
        {layout === "grid" && (
          <nav className="projects-sidebar" aria-label="Project views">
            {renderFilters()}
            <CassieDiver />
          </nav>
        )}

        {/* Main area */}
        <main className="projects-main">
          <div className="projects-header">
            <div className="projects-heading">
              <h1 className="projects-title">Your Projects</h1>
              <p className="projects-subtitle">Dive back in, or start something new</p>
            </div>

            <div className="projects-actions">
              {view.id === "trash" && <Button className="projects-empty-trash" disabled={loading || deleting || updating.size > 0 || trashedProjects.length === 0}
                onClick={() => setEmptyTrashOpen(true)}>Empty trash</Button>}
              <label className="projects-search">
                <img src={searchIcon} alt="" />
                <input
                  type="search"
                  aria-label="Search projects"
                  placeholder="Search projects..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="projects-new"
                onClick={handleNewProject}
              >
                + New Project
              </button>
            </div>
            {layout === "ribbon" && (
              <nav className="projects-ribbon-filters" aria-label="Project views">
                {renderFilters()}
              </nav>
            )}
          </div>

          <div className={`projects-content${layout === "ribbon" ? " is-ribbon" : ""}`} ref={contentRef}>
            <div className="projects-layout-switch" role="group" aria-label="Project layout">
              <button type="button" aria-pressed={layout === "ribbon"} onClick={() => setLayout("ribbon")}>Current ribbon</button>
              <button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")}>Grid view</button>
            </div>
            {renderContent()}
          </div>
        </main>
      </div>

      {creatingNew && <NewProjectModal onClose={() => { pendingOwnClip.current = null; setCreatingNew(false); }} onCreate={createProject} />}
      {emptyTrashOpen && (
        <Modal title="Empty trash?" onClose={() => !deleting && setEmptyTrashOpen(false)}>
          <p className="projects-delete-text">
            Permanently delete all <strong>{trashedProjects.length}</strong> trashed projects and their sessions and clips? This cannot be undone.
          </p>
          <div className="projects-delete-actions">
            <Button variant="ghost" size="sm" onClick={() => setEmptyTrashOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={confirmEmptyTrash} disabled={deleting}>
              {deleting ? <Spinner size={14} label="Deleting" /> : "Empty trash permanently"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default ProjectsPage;

// Always present under Trash, independent of project data, view, or loading state.
function CassieDiver() {
  return (
    <div className="projects-diver">
      <CassieSwimmer className="projects-diver-image" />
      <span className="projects-diver-bubbles" aria-hidden="true">
        <span /><span /><span />
      </span>
    </div>
  );
}
