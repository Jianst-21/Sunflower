export function App() {
  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: 'var(--space-6)',
      }}
    >
      <div style={{ textAlign: 'center', maxWidth: '420px' }}>
        <h1
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize: 'clamp(1.75rem, 3vw, 2.5rem)',
            fontWeight: 500,
            letterSpacing: '-0.02em',
            color: 'var(--text-primary)',
          }}
        >
          Sunflower
        </h1>
        <p
          style={{
            marginTop: 'var(--space-2)',
            color: 'var(--text-muted)',
            fontSize: '0.9375rem',
          }}
        >
          Digital botanical code studio ready for WebGL stage initialization.
        </p>
      </div>
    </main>
  );
}
