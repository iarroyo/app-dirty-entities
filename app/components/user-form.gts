import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { trackedArray } from '@ember/reactive/collections';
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

class User {
  @tracked name = '';
  @tracked email = '';
  @tracked age = 0;
  @tracked bio = '';
  @tracked role = '';
  tags: string[] = [];

  constructor(data: UserShape) {
    this.name = data.name;
    this.email = data.email;
    this.age = data.age;
    this.bio = data.bio;
    this.role = data.role;
    this.tags = trackedArray([...data.tags]) as unknown as string[];
  }
}

function makeUser(values: UserShape = INITIAL_USER) {
  return dirtyEntity(new User(values));
}

// ---------------------------------------------------------------------------
// Shared input classes
// ---------------------------------------------------------------------------

const inputCls =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-[0.9375rem] text-gray-900 bg-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/[.15]';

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
    <div class='max-w-[920px] mx-auto px-5 py-10 bg-slate-100 min-h-screen'>

      <header class='mb-8'>
        <h1 class='text-[1.75rem] font-bold text-slate-900 tracking-tight'>User Profile</h1>
        <p class='mt-1 text-slate-500 text-[0.9375rem]'>Edit the form — the status panel reacts in real time.</p>
      </header>

      <div class='grid grid-cols-[1fr_272px] gap-6 items-start'>

        {{! ── FORM ─────────────────────────────────────────────────────── }}
        <form class='bg-white rounded-[14px] p-[1.875rem] shadow-sm' novalidate>

          {{! Name }}
          <div class='mb-[1.375rem]'>
            <label for='name' class='block text-sm font-medium text-gray-700 mb-1.5'>Name</label>
            <input
              id='name'
              type='text'
              class={{inputCls}}
              value={{this.user.name}}
              {{on 'input' this.handleName}}
            />
          </div>

          {{! Email }}
          <div class='mb-[1.375rem]'>
            <label for='email' class='block text-sm font-medium text-gray-700 mb-1.5'>Email</label>
            <input
              id='email'
              type='email'
              class={{inputCls}}
              value={{this.user.email}}
              {{on 'input' this.handleEmail}}
            />
          </div>

          {{! Age }}
          <div class='mb-[1.375rem]'>
            <label for='age' class='block text-sm font-medium text-gray-700 mb-1.5'>Age</label>
            <input
              id='age'
              type='number'
              min='0'
              max='120'
              class='w-24 px-3 py-2 border border-gray-300 rounded-lg text-[0.9375rem] text-gray-900 bg-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/[.15]'
              value={{this.user.age}}
              {{on 'input' this.handleAge}}
            />
          </div>

          {{! Bio }}
          <div class='mb-[1.375rem]'>
            <label for='bio' class='block text-sm font-medium text-gray-700 mb-1.5'>Bio</label>
            <textarea
              id='bio'
              rows='3'
              class='w-full px-3 py-2 border border-gray-300 rounded-lg text-[0.9375rem] text-gray-900 bg-white outline-none resize-y transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/[.15]'
              value={{this.user.bio}}
              {{on 'input' this.handleBio}}
            ></textarea>
          </div>

          {{! Role }}
          <div class='mb-[1.375rem]'>
            <span class='block text-sm font-medium text-gray-700 mb-1.5'>Role</span>
            <div class='flex gap-6 flex-wrap'>
              <label class='flex items-center gap-1.5 text-[0.9375rem] cursor-pointer text-gray-700'>
                <input
                  type='radio'
                  name='role'
                  class='accent-indigo-500 w-4 h-4 cursor-pointer'
                  checked={{this.isViewer}}
                  {{on 'change' (fn this.setRole 'viewer')}}
                />
                Viewer
              </label>
              <label class='flex items-center gap-1.5 text-[0.9375rem] cursor-pointer text-gray-700'>
                <input
                  type='radio'
                  name='role'
                  class='accent-indigo-500 w-4 h-4 cursor-pointer'
                  checked={{this.isEditor}}
                  {{on 'change' (fn this.setRole 'editor')}}
                />
                Editor
              </label>
              <label class='flex items-center gap-1.5 text-[0.9375rem] cursor-pointer text-gray-700'>
                <input
                  type='radio'
                  name='role'
                  class='accent-indigo-500 w-4 h-4 cursor-pointer'
                  checked={{this.isAdmin}}
                  {{on 'change' (fn this.setRole 'admin')}}
                />
                Admin
              </label>
            </div>
          </div>

          {{! Tags }}
          <div>
            <span class='block text-sm font-medium text-gray-700 mb-1.5'>Tags</span>
            <div class='flex flex-wrap gap-2 min-h-[2rem] mb-2.5'>
              {{#each this.user.tags as |tag|}}
                <span class='inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-[0.8125rem] font-medium'>
                  {{tag}}
                  <button
                    type='button'
                    class='bg-transparent border-0 cursor-pointer text-indigo-500 text-base leading-none flex items-center opacity-70 hover:opacity-100 hover:text-red-500 transition-[opacity,color] pl-0.5'
                    {{on 'click' (fn this.removeTag tag)}}
                  >×</button>
                </span>
              {{/each}}
            </div>
            <div class='flex gap-2'>
              <input
                type='text'
                class='flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/[.15]'
                placeholder='New tag…'
                value={{this.newTagInput}}
                {{on 'input' this.handleNewTagInput}}
                {{on 'keydown' this.handleTagKeydown}}
              />
              <button
                type='button'
                class='px-4 py-2 bg-indigo-500 text-white border-0 rounded-lg text-sm font-medium cursor-pointer hover:bg-indigo-700 whitespace-nowrap transition-colors'
                {{on 'click' this.addTag}}
              >
                Add
              </button>
            </div>
          </div>

        </form>

        {{! ── STATUS PANEL ─────────────────────────────────────────────── }}
        <aside class='bg-white rounded-[14px] p-6 shadow-sm sticky top-5'>
          <h2 class='text-[0.9375rem] font-semibold text-slate-900 mb-4'>Entity Status</h2>

          <div
            class='{{if this.user.isDirty "bg-orange-50 text-orange-700" "bg-green-50 text-green-600"}} px-3.5 py-2 rounded-lg text-sm font-medium text-center mb-[1.125rem] transition-[background,color]'
          >
            {{if this.user.isDirty '● Unsaved changes' '✓ Up to date'}}
          </div>

          {{#if this.user.isDirty}}
            <div class='mb-[1.125rem]'>
              <p class='text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-slate-400 mb-2'>
                Dirty fields
              </p>
              <ul class='list-none'>
                {{#each this.user.dirtyFields as |field|}}
                  <li class='flex items-center gap-2 py-[0.3125rem] text-sm text-gray-700 border-b border-slate-100 last:border-b-0'>
                    <span class='w-1.5 h-1.5 rounded-full bg-orange-400 shrink-0'></span>
                    {{field}}
                  </li>
                {{/each}}
              </ul>
            </div>
          {{/if}}

          <div class='flex gap-2'>
            <button
              type='button'
              class='flex-1 px-4 py-[0.5625rem] border-0 rounded-lg text-sm font-medium cursor-pointer bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-[background,opacity]'
              disabled={{unless this.user.isDirty true}}
              {{on 'click' this.reset}}
            >
              Reset
            </button>
            <button
              type='button'
              class='flex-1 px-4 py-[0.5625rem] border-0 rounded-lg text-sm font-medium cursor-pointer bg-indigo-500 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-[background,opacity]'
              disabled={{unless this.user.isDirty true}}
              {{on 'click' this.save}}
            >
              Save
            </button>
          </div>

          {{#if this.savedTime}}
            <p class='mt-3.5 text-[0.8125rem] text-green-600 text-center'>Saved at {{this.savedTime}}</p>
          {{/if}}
        </aside>

      </div>
    </div>
  </template>
}
