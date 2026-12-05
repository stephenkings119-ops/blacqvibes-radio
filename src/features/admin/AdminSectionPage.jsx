export default function AdminSectionPage({ table, title }) {
  return (
    <section className="admin-page">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>{title}</h1>
          <p>Manage {title.toLowerCase()} for BlacqVibes Radio.</p>
        </div>
        <span className="admin-table-tag">{table}</span>
      </div>
      <div className="admin-card admin-card--notice">
        <span className="admin-eyebrow">PLACEHOLDER</span>
        <h2>Management tools are not implemented yet.</h2>
        <p>
          This route is protected by your account permissions, but it does not
          display or modify records yet. Future tools will use the existing{" "}
          <code>{table}</code> schema and RLS policies; no sample content is
          shown here.
        </p>
      </div>
    </section>
  );
}
