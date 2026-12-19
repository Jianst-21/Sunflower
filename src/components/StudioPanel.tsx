import { useState, type KeyboardEvent } from 'react';
import { getPalettesForFlower } from '../flowers/palettes';
import { LIST_FLOWERS } from '../flowers/registry';
import {
  normalizeBloomCount,
  supportsMultiBloom,
  type BloomCount,
  type FlowerId,
  type FlowerPalette,
  type PetalFontStyle,
  type WordPackId,
} from '../flowers/types';
import { MAX_CUSTOM_WORDS, WORD_PACKS } from '../flowers/word-packs';
import {
  hasGreetingText,
  MAX_MESSAGE_LENGTH,
  MAX_SENDER_LENGTH,
  MAX_TITLE_LENGTH,
  type SharePayloadV1,
} from '../state/share-url';
import styles from './StudioPanel.module.css';

type StudioTab = 'flower' | 'text' | 'share';

const STUDIO_TABS: ReadonlyArray<{ id: StudioTab; label: string }> = [
  { id: 'flower', label: 'Flower' },
  { id: 'text', label: 'Text' },
  { id: 'share', label: 'Share' },
];

const BLOOM_COUNT_OPTIONS: ReadonlyArray<{
  count: BloomCount;
  label: string;
  description: string;
}> = [
  {
    count: 1,
    label: 'Single',
    description: 'One stem with a single full-size bloom.',
  },
  {
    count: 3,
    label: '3 Blooms',
    description: 'One branching stem carrying three larger blooms.',
  },
  {
    count: 5,
    label: '5 Blooms',
    description: 'One branching stem carrying five staggered blooms.',
  },
];

export interface StudioPanelProps {
  isDesktop: boolean;
  state: SharePayloadV1;
  customWordsInput: string;
  customWordsCount: number;
  copyFeedback: string | null;
  manualShareUrl: string | null;
  exportError: string | null;
  isExporting: boolean;
  onSelectFlower: (flower: FlowerId) => void;
  onSelectBloomCount: (count: BloomCount) => void;
  onSelectPalette: (paletteId: string) => void;
  onSelectWordPack: (wordPack: WordPackId) => void;
  onCustomWordsChange: (value: string) => void;
  onSelectPetalFont: (font: PetalFontStyle) => void;
  onTitleChange: (value: string) => void;
  onMessageChange: (value: string) => void;
  onSenderChange: (value: string) => void;
  onToggleShowCode: () => void;
  onCopyShareLink: () => void;
  onDownloadPng: () => void;
}

function rgbTuple(color: readonly [number, number, number]): string {
  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

function swatchGradient(palette: FlowerPalette): string {
  return `linear-gradient(135deg, ${rgbTuple(palette.petalInner)} 0%, ${rgbTuple(palette.petalOuter)} 100%)`;
}

function CheckMark() {
  return (
    <svg
      className={styles.checkIcon}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="3.25 8.5 6.5 11.75 12.75 4.75" />
    </svg>
  );
}

export function StudioPanel({
  isDesktop,
  state,
  customWordsInput,
  customWordsCount,
  copyFeedback,
  manualShareUrl,
  exportError,
  isExporting,
  onSelectFlower,
  onSelectBloomCount,
  onSelectPalette,
  onSelectWordPack,
  onCustomWordsChange,
  onSelectPetalFont,
  onTitleChange,
  onMessageChange,
  onSenderChange,
  onToggleShowCode,
  onCopyShareLink,
  onDownloadPng,
}: StudioPanelProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('flower');

  const palettes = getPalettesForFlower(state.flower);
  const canMultiBloom = supportsMultiBloom(state.flower);
  const activeBloomCount = normalizeBloomCount(state.flower, state.bloomCount);
  const activeBloomOption =
    BLOOM_COUNT_OPTIONS.find((option) => option.count === activeBloomCount) ??
    BLOOM_COUNT_OPTIONS[0];
  const activePack =
    WORD_PACKS.find((pack) => pack.id === state.wordPack) ?? WORD_PACKS[0];
  const titleValue = state.title ?? '';
  const messageValue = state.message ?? '';
  const senderValue = state.sender ?? '';
  const greetingEmpty = !hasGreetingText({
    title: titleValue,
    message: messageValue,
    sender: senderValue,
  });

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex = index;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % STUDIO_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + STUDIO_TABS.length) % STUDIO_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = STUDIO_TABS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = STUDIO_TABS[nextIndex];
    setActiveTab(nextTab.id);
    document.getElementById(`studio-tab-${nextTab.id}`)?.focus();
  };

  const sectionAttrs = (tab: StudioTab, headingId: string) => {
    if (isDesktop) {
      return {
        id: `studio-panel-${tab}`,
        'aria-labelledby': headingId,
        hidden: false,
      };
    }
    return {
      id: `studio-panel-${tab}`,
      role: 'tabpanel' as const,
      'aria-labelledby': `studio-tab-${tab}`,
      hidden: activeTab !== tab,
    };
  };

  return (
    <aside className={styles.panel} aria-label="Studio controls">
      <header className={styles.header}>
        <h1 className={styles.title}>Sunflower</h1>
        <p className={styles.subtitle}>Digital Botanical Code Studio</p>
      </header>

      {!isDesktop ? (
        <div
          className={styles.tablist}
          role="tablist"
          aria-label="Studio sections"
        >
          {STUDIO_TABS.map((tab, index) => {
            const isSelected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                id={`studio-tab-${tab.id}`}
                type="button"
                role="tab"
                className={styles.tab}
                aria-selected={isSelected}
                aria-controls={`studio-panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className={styles.body}>
        <section
          className={styles.section}
          {...sectionAttrs('flower', 'studio-heading-flower')}
        >
          <h2 id="studio-heading-flower" className={styles.sectionTitle}>
            Flower &amp; Palette
          </h2>

          <div className={styles.group}>
            <h3 className={styles.groupLabel}>Species</h3>
            <div className={styles.speciesGrid}>
              {LIST_FLOWERS.map((flower) => {
                const isActive = flower.id === state.flower;
                return (
                  <button
                    key={flower.id}
                    type="button"
                    className={styles.speciesCard}
                    aria-pressed={isActive}
                    onClick={() => onSelectFlower(flower.id)}
                  >
                    <span className={styles.speciesText}>
                      <span className={styles.speciesName}>{flower.name}</span>
                      <span className={styles.speciesSubtitle}>
                        {flower.subtitle}
                      </span>
                    </span>
                    {isActive ? <CheckMark /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {canMultiBloom ? (
            <div className={styles.group}>
              <h3 className={styles.groupLabel}>Blooms</h3>
              <div className={styles.segmentedThree}>
                {BLOOM_COUNT_OPTIONS.map((option) => {
                  const isActive = option.count === activeBloomCount;
                  return (
                    <button
                      key={option.count}
                      type="button"
                      className={styles.choiceButton}
                      aria-pressed={isActive}
                      onClick={() => onSelectBloomCount(option.count)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className={styles.helper}>{activeBloomOption.description}</p>
            </div>
          ) : null}

          <div className={styles.group}>
            <h3 className={styles.groupLabel}>Palette</h3>
            <div className={styles.paletteList}>
              {palettes.map((palette) => {
                const isActive = palette.id === state.palette;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    className={styles.paletteButton}
                    aria-pressed={isActive}
                    onClick={() => onSelectPalette(palette.id)}
                  >
                    <span
                      className={styles.swatch}
                      aria-hidden="true"
                      style={{ backgroundImage: swatchGradient(palette) }}
                    />
                    <span className={styles.paletteLabel}>{palette.label}</span>
                    {isActive ? <CheckMark /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section
          className={styles.section}
          {...sectionAttrs('text', 'studio-heading-text')}
        >
          <h2 id="studio-heading-text" className={styles.sectionTitle}>
            Words &amp; Message
          </h2>

          <div className={styles.group}>
            <h3 className={styles.groupLabel}>Word Pack</h3>
            <div className={styles.packGrid}>
              {WORD_PACKS.map((pack) => {
                const isActive = pack.id === state.wordPack;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    className={styles.choiceButton}
                    aria-pressed={isActive}
                    onClick={() => onSelectWordPack(pack.id)}
                  >
                    {pack.label}
                  </button>
                );
              })}
            </div>
            <p className={styles.helper}>{activePack.description}</p>
          </div>

          {state.wordPack === 'custom' ? (
            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label htmlFor="custom-words" className={styles.label}>
                  Custom petal words
                </label>
                <span className={styles.counter}>
                  {customWordsCount}/{MAX_CUSTOM_WORDS}
                </span>
              </div>
              <textarea
                id="custom-words"
                className={styles.textarea}
                rows={2}
                placeholder="bloom, warmth, always"
                value={customWordsInput}
                onChange={(event) => onCustomWordsChange(event.target.value)}
              />
              <p className={styles.helper}>
                Separate up to 5 words or short phrases, up to 24 characters
                each, with commas or new lines. Leave blank to use this
                flower&apos;s curated botanical words.
              </p>
            </div>
          ) : null}

          <div className={styles.group}>
            <h3 className={styles.groupLabel}>Petal Style</h3>
            <div
              className={styles.segmented}
              role="group"
              aria-label="Petal style"
            >
              <button
                type="button"
                className={`${styles.choiceButton} ${styles.serifOption}`}
                aria-pressed={state.petalFont === 'serif'}
                onClick={() => onSelectPetalFont('serif')}
              >
                Poetic Serif
              </button>
              <button
                type="button"
                className={`${styles.choiceButton} ${styles.monoOption}`}
                aria-pressed={state.petalFont === 'mono'}
                onClick={() => onSelectPetalFont('mono')}
              >
                Code Mono
              </button>
            </div>
          </div>

          <div className={styles.group}>
            <h3 className={styles.groupLabel}>Greeting Message</h3>

            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label htmlFor="greeting-title" className={styles.label}>
                  Title
                </label>
                <span className={styles.counter}>
                  {titleValue.length}/{MAX_TITLE_LENGTH}
                </span>
              </div>
              <input
                id="greeting-title"
                type="text"
                className={styles.input}
                maxLength={MAX_TITLE_LENGTH}
                placeholder="Optional title"
                value={titleValue}
                onChange={(event) => onTitleChange(event.target.value)}
              />
            </div>

            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label htmlFor="greeting-message" className={styles.label}>
                  Message
                </label>
                <span className={styles.counter}>
                  {messageValue.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
              <textarea
                id="greeting-message"
                className={styles.textarea}
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="Write a short note..."
                value={messageValue}
                onChange={(event) => onMessageChange(event.target.value)}
              />
            </div>

            <div className={styles.field}>
              <div className={styles.fieldHeader}>
                <label htmlFor="greeting-sender" className={styles.label}>
                  From / To
                </label>
                <span className={styles.counter}>
                  {senderValue.length}/{MAX_SENDER_LENGTH}
                </span>
              </div>
              <input
                id="greeting-sender"
                type="text"
                className={styles.input}
                maxLength={MAX_SENDER_LENGTH}
                placeholder="Your name or recipient"
                value={senderValue}
                onChange={(event) => onSenderChange(event.target.value)}
              />
            </div>

            {greetingEmpty ? (
              <p className={styles.helper}>
                Leave message fields blank to show the 3D flower without a quote
                card.
              </p>
            ) : null}
          </div>

          <div className={styles.switchRow}>
            <div className={styles.switchCopy}>
              <label htmlFor="show-code-toggle" className={styles.switchLabel}>
                Show Live Code
              </label>
              <span className={styles.helper}>
                Displays procedural coordinate lines synced to each bloom phase.
              </span>
            </div>
            <button
              id="show-code-toggle"
              type="button"
              role="switch"
              aria-checked={state.showCode}
              className={styles.switchControl}
              onClick={onToggleShowCode}
            >
              <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
              </span>
            </button>
          </div>
        </section>

        <section
          className={styles.section}
          {...sectionAttrs('share', 'studio-heading-share')}
        >
          <h2 id="studio-heading-share" className={styles.sectionTitle}>
            Share &amp; Export
          </h2>
          <p className={styles.helper}>
            Share links carry your flower, palette, words, and optional note
            directly inside the URL.
          </p>

          <div className={styles.shareActions}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={onCopyShareLink}
            >
              Copy Share Link
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={isExporting}
              onClick={onDownloadPng}
            >
              {isExporting ? 'Saving PNG...' : 'Download PNG'}
            </button>
          </div>

          {copyFeedback ? (
            <p
              className={styles.statusMessage}
              role="status"
              aria-live="polite"
            >
              {copyFeedback}
            </p>
          ) : null}

          {manualShareUrl ? (
            <div className={styles.manualCopyBox}>
              <label htmlFor="manual-share-url" className={styles.label}>
                Shareable link
              </label>
              <input
                id="manual-share-url"
                type="text"
                readOnly
                value={manualShareUrl}
                aria-label="Shareable link"
                className={`${styles.input} ${styles.monoInput}`}
                onFocus={(event) => event.currentTarget.select()}
              />
              <p className={styles.helper}>
                Clipboard access was blocked. Copy this link manually.
              </p>
            </div>
          ) : null}

          {exportError ? (
            <p className={styles.errorText} role="alert">
              {exportError}
            </p>
          ) : null}
        </section>
      </div>
    </aside>
  );
}
