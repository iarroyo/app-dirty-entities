import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { dirtyEntity } from 'app-dirty-entities/utils/dirty-entity';

// ---------------------------------------------------------------------------
// Initial shape — also serves as the "factory" for new dirtyEntity instances
// ---------------------------------------------------------------------------

const INITIAL_USER = {
  name: 'Alice Smith',
  email: 'alice@example.com',
  age: 30,
  bio: 'Full-stack developer from San Francisco.',
  role: 'editor',
  tags: ['frontend', 'typescript'] as string[],
};

type UserShape = typeof INITIAL_USER;

function makeUser(values: UserShape = INITIAL_USER) {
  return dirtyEntity({
    name: values.name,
    email: values.email,
    age: values.age,
    bio: values.bio,
    role: values.role,
    tags: [...values.tags],
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default class UserForm extends Component {
  // user is @tracked so that reassigning it on save triggers a re-render
  @tracked user = makeUser();
  @tracked newTagInput = '';
  @tracked savedAt: Date | null = null;

  // ---- primitive field handlers -------------------------------------------

  handleName = (e: Event) => {
    this.user.name = (e.target as HTMLInputElement).value;
  };

  handleEmail = (e: Event) => {
    this.user.email = (e.target as HTMLInputElement).value;
  };

  handleAge = (e: Event) => {
    const n = (e.target as HTMLInputElement).valueAsNumber;
    if (!Number.isNaN(n)) this.user.age = n;
  };

  handleBio = (e: Event) => {
    this.user.bio = (e.target as HTMLTextAreaElement).value;
  };

  // ---- role (radio group) -------------------------------------------------

  get isViewer() {
    return this.user.role === 'viewer';
  }
  get isEditor() {
    return this.user.role === 'editor';
  }
  get isAdmin() {
    return this.user.role === 'admin';
  }

  setRole = (role: string) => {
    this.user.role = role;
  };

  // ---- tags (trackedArray) ------------------------------------------------

  handleNewTagInput = (e: Event) => {
    this.newTagInput = (e.target as HTMLInputElement).value;
  };

  handleTagKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.addTag();
    }
  };

  addTag = () => {
    const tag = this.newTagInput.trim();
    if (tag && !this.user.tags.includes(tag)) {
      this.user.tags.push(tag);
      this.newTagInput = '';
    }
  };

  removeTag = (tag: string) => {
    const idx = this.user.tags.indexOf(tag);
    if (idx > -1) this.user.tags.splice(idx, 1);
  };

  // ---- form actions -------------------------------------------------------

  reset = () => {
    this.user.reset();
  };

  // "Save" snapshots the current values as the new baseline — from that
  // point isDirty becomes false and future edits are compared against them.
  save = () => {
    this.user = makeUser({
      name: this.user.name,
      email: this.user.email,
      age: this.user.age,
      bio: this.user.bio,
      role: this.user.role,
      tags: [...this.user.tags],
    });
    this.savedAt = new Date();
  };

  get savedTime() {
    return this.savedAt?.toLocaleTimeString();
  }

  // ---- template -----------------------------------------------------------

  <template>
    <div class='demo'>
      <header class='demo-header'>
        <h1>User Profile</h1>
        <p class='demo-subtitle'>Edit the form — the status panel reacts in real time.</p>
      </header>

      <div class='demo-layout'>

        {{! ── FORM ─────────────────────────────────────────────────────── }}
        <form class='user-form' novalidate>

          <div class='field'>
            <label for='name'>Name</label>
            <input
              id='name'
              type='text'
              value={{this.user.name}}
              {{on 'input' this.handleName}}
            />
          </div>

          <div class='field'>
            <label for='email'>Email</label>
            <input
              id='email'
              type='email'
              value={{this.user.email}}
              {{on 'input' this.handleEmail}}
            />
          </div>

          <div class='field'>
            <label for='age'>Age</label>
            <input
              id='age'
              type='number'
              min='0'
              max='120'
              value={{this.user.age}}
              {{on 'input' this.handleAge}}
            />
          </div>

          <div class='field'>
            <label for='bio'>Bio</label>
            <textarea
              id='bio'
              rows='3'
              value={{this.user.bio}}
              {{on 'input' this.handleBio}}
            ></textarea>
          </div>

          <div class='field'>
            <span class='field-label'>Role</span>
            <div class='radio-group'>
              <label class='radio-label'>
                <input
                  type='radio'
                  name='role'
                  checked={{this.isViewer}}
                  {{on 'change' (fn this.setRole 'viewer')}}
                />
                Viewer
              </label>
              <label class='radio-label'>
                <input
                  type='radio'
                  name='role'
                  checked={{this.isEditor}}
                  {{on 'change' (fn this.setRole 'editor')}}
                />
                Editor
              </label>
              <label class='radio-label'>
                <input
                  type='radio'
                  name='role'
                  checked={{this.isAdmin}}
                  {{on 'change' (fn this.setRole 'admin')}}
                />
                Admin
              </label>
            </div>
          </div>

          <div class='field'>
            <span class='field-label'>Tags</span>
            <div class='tags-list'>
              {{#each this.user.tags as |tag|}}
                <span class='tag'>
                  {{tag}}
                  <button
                    type='button'
                    class='tag-remove'
                    {{on 'click' (fn this.removeTag tag)}}
                  >×</button>
                </span>
              {{/each}}
            </div>
            <div class='tags-input-row'>
              <input
                type='text'
                class='tag-input'
                placeholder='New tag…'
                value={{this.newTagInput}}
                {{on 'input' this.handleNewTagInput}}
                {{on 'keydown' this.handleTagKeydown}}
              />
              <button type='button' class='btn-add-tag' {{on 'click' this.addTag}}>
                Add
              </button>
            </div>
          </div>

        </form>

        {{! ── STATUS PANEL ─────────────────────────────────────────────── }}
        <aside class='status-panel'>
          <h2 class='status-title'>Entity Status</h2>

          <div class='status-badge {{if this.user.isDirty "is-dirty" "is-clean"}}'>
            {{if this.user.isDirty '● Unsaved changes' '✓ Up to date'}}
          </div>

          {{#if this.user.isDirty}}
            <div class='dirty-fields'>
              <p class='dirty-fields-label'>Dirty fields</p>
              <ul>
                {{#each this.user.dirtyFields as |field|}}
                  <li class='dirty-field-item'>{{field}}</li>
                {{/each}}
              </ul>
            </div>
          {{/if}}

          <div class='status-actions'>
            <button
              type='button'
              class='btn btn-secondary'
              disabled={{unless this.user.isDirty true}}
              {{on 'click' this.reset}}
            >
              Reset
            </button>
            <button
              type='button'
              class='btn btn-primary'
              disabled={{unless this.user.isDirty true}}
              {{on 'click' this.save}}
            >
              Save
            </button>
          </div>

          {{#if this.savedTime}}
            <p class='saved-notice'>Saved at {{this.savedTime}}</p>
          {{/if}}
        </aside>

      </div>
    </div>
  </template>
}
