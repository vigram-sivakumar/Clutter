import React, { Fragment } from 'react';
import { useRovingNavigation } from '../../../interaction/useRovingNavigation';
import { Button } from '../../../components/button/Button.jsx';
import { CountBadge } from '../../../components/count-badge/CountBadge.jsx';
import { EmptyEntry } from '../../../components/entry/EmptyEntry.jsx';
import { Entry } from '../../../components/entry/Entry.jsx';
import { TreeEntryLeading } from '../../../components/entry/TreeEntryLeading.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { buildResourceMenu } from '../../resource-actions/buildResourceMenu.ts';
import { SidebarEntryActions } from '../SidebarEntryActions';
import { SidebarNavigation } from '../SidebarNavigation';
import { SidebarNoteEntry } from '../SidebarNoteEntry';
import { SidebarSection } from '../SidebarSection';
import { SidebarView } from '../SidebarView';
import { useSidebarMenus } from '../useSidebarMenus.ts';

function projectTags(tags, state) {
  const pinned = tags.filter((tag) => tag.pinned);
  const others = tags.filter((tag) => !tag.pinned && tag.children.length > 0);
  const unused = tags.filter((tag) => !tag.pinned && tag.children.length === 0);
  const sections = [
    { id: 'pinned', title: 'Pinned', tags: pinned },
    { id: 'others', title: pinned.length ? 'Others' : undefined, tags: others },
    { id: 'unused', tags: unused },
  ];
  const ids = [];
  const parents = new Map();
  const visibleTags = new Map();
  const groups = sections
    .filter((section) => section.tags.length > 0)
    .map(({ id, title, tags: groupTags }) => {
      const expanded = !title || !state.collapsed[id];
      const rows = expanded
        ? groupTags.map((tag) => {
            const isExpanded =
              tag.children.length > 0 && !!state.expanded[tag.id];
            const children = isExpanded
              ? tag.children.map((child) => ({
                  ...child,
                  navigationId: JSON.stringify([tag.id, child.id]),
                }))
              : [];
            ids.push(tag.id);
            const row = { tag, isExpanded, children };
            visibleTags.set(tag.id, row);
            for (const child of children) {
              ids.push(child.navigationId);
              parents.set(child.navigationId, tag.id);
            }
            return row;
          })
        : [];
      return { id, title, expanded, rows };
    });
  return { groups, ids, parents, visibleTags };
}

function TidyTagsDivider() {
  return (
    <Entry
      className="tags-tidy-divider"
      hideTrailingOnHover={false}
      trailing={
        <Button
          className="tags-tidy-divider__action"
          variant="ghost"
          interaction="subtle"
          size="xs"
          leading={<AppIcon icon="brush" size={12} slotSize={12} />}
          aria-label="Tidy unused tags"
          disabled
        >
          Tidy
        </Button>
      }
    >
      <span className="tags-tidy-divider__line" aria-hidden="true" />
    </Entry>
  );
}

function TagRow({ tag, isExpanded, onToggle, menu }) {
  const count = new Set(tag.children.map((child) => child.noteId ?? child.id))
    .size;
  return (
    <Entry
      navigationId={tag.id}
      leading={
        <TreeEntryLeading
          icon="tag"
          itemType="tag"
          emoji={tag.emoji}
          isEmpty={tag.children.length === 0}
          isExpanded={isExpanded}
          onExpandToggle={onToggle}
        />
      }
      trailing={
        count > 0 && (
          <CountBadge
            size="small"
            count={count}
            className="count-badge--on-sidebar-hover"
          />
        )
      }
      actions={<SidebarEntryActions addLabel="New note" menu={menu} />}
    >
      <span className="tag__title">{tag.title}</span>
    </Entry>
  );
}

function TagContextEntry({ item, menu }) {
  return (
    <Entry
      navigationId={item.navigationId}
      level={1}
      leading={
        <AppIcon className="tag-context-entry__icon" icon="squiggleLine" />
      }
      actions={<SidebarEntryActions menu={menu} />}
    >
      <span className="tag-context-entry__text">{item.title}</span>
    </Entry>
  );
}

export function TagsSidebarView({ tags, state, setState, buildNoteMenu, unavailable = false }) {
  const menu = useSidebarMenus();
  const { groups, ids, parents, visibleTags } = projectTags(tags, state);
  const toggleTag = (id) =>
    setState((value) => ({
      ...value,
      expanded: { ...value.expanded, [id]: !value.expanded[id] },
    }));
  const rowNavigation = useRovingNavigation(ids, '', 'vertical', {
    rowControls: true,
    recoverFocus: { enabled: () => true },
    onHierarchyKey(id, key, focusItem) {
      const row = visibleTags.get(id);
      if (key === 'ArrowRight') {
        if (!row?.tag.children.length) return;
        if (row.isExpanded) focusItem(row.children[0].navigationId);
        else toggleTag(id);
      } else if (row?.isExpanded) {
        toggleTag(id);
      } else {
        const parent = parents.get(id);
        if (parent) focusItem(parent);
      }
    },
  });

  return (
    <SidebarView
      rowNavigation={rowNavigation}
      navigation={
        <SidebarSection>
          <SidebarNavigation title="New" leading={<AppIcon icon="plus" />} />
        </SidebarSection>
      }
    >
      {unavailable ? <SidebarSection><EmptyEntry>Tags are not available yet</EmptyEntry></SidebarSection> : tags.length === 0 && (
        <SidebarSection hasHeader title="No tags yet">
          <EmptyEntry>Type # followed by a tag name in any note</EmptyEntry>
        </SidebarSection>
      )}
      {!unavailable && groups.map(({ id, title, expanded, rows }) => (
        <SidebarSection
          key={id}
          hasHeader={!!title}
          title={title}
          isCollapsible={!!title}
          isTitleToggle={!!title}
          isExpanded={expanded}
          onExpandedChange={(open) =>
            setState((value) => ({
              ...value,
              collapsed: { ...value.collapsed, [id]: !open },
            }))
          }
        >
          {id === 'unused' && <TidyTagsDivider />}
          {rows.map(({ tag, isExpanded, children }) => (
            <Fragment key={tag.id}>
              <TagRow
                tag={tag}
                isExpanded={isExpanded}
                onToggle={() => toggleTag(tag.id)}
                menu={menu(
                  tag.id,
                  buildResourceMenu({
                    kind: 'tag',
                    id: tag.id,
                    pinned: tag.pinned,
                  })
                )}
              />
              {children.map((item) =>
                item.kind === 'context' ? (
                  <TagContextEntry
                    key={item.navigationId}
                    item={item}
                    menu={menu(
                      item.navigationId,
                      buildResourceMenu({ kind: 'tag-line', id: item.id })
                    )}
                  />
                ) : (
                  <SidebarNoteEntry
                    key={item.navigationId}
                    navigationId={item.navigationId}
                    item={item}
                    menu={handlers => menu(item.navigationId, buildNoteMenu(item.id, handlers))}
                    level={1}
                    selected={state.selectedNote === item.id}
                    onSelect={() =>
                      setState((value) => ({ ...value, selectedNote: item.id }))
                    }
                  />
                )
              )}
            </Fragment>
          ))}
        </SidebarSection>
      ))}
    </SidebarView>
  );
}
