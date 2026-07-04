import { COMPONENT_BINDING_PROTOCOL_VERSION } from '../protocol.js';

export const vantAdapter = {
  protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
  id: 'vant',
  displayName: 'Vant',
  libraryVersionRange: '^4',
  runtime: 'vue3',
  defaultTheme: {
    primaryColor: '#1989fa',
    buttonBorderRadius: '2px',
    buttonDefaultHeight: '44px',
    fontSizeMd: '14px'
  },
  themeCapabilities: {
    cssVars: {
      primaryColor: '--van-primary-color',
      buttonBorderRadius: '--van-button-border-radius',
      buttonDefaultHeight: '--van-button-default-height',
      fontSizeMd: '--van-font-size-md'
    }
  },
  imports: {
    VanButton: { source: 'vant', name: 'Button', as: 'VanButton' },
    VanField: { source: 'vant', name: 'Field', as: 'VanField' },
    VanCell: { source: 'vant', name: 'Cell', as: 'VanCell' },
    VanCard: { source: 'vant', name: 'Card', as: 'VanCard' },
    VanImage: { source: 'vant', name: 'Image', as: 'VanImage' },
    VanTag: { source: 'vant', name: 'Tag', as: 'VanTag' },
    VanBadge: { source: 'vant', name: 'Badge', as: 'VanBadge' },
    VanList: { source: 'vant', name: 'List', as: 'VanList' },
    VanTabs: { source: 'vant', name: 'Tabs', as: 'VanTabs' },
    VanPopup: { source: 'vant', name: 'Popup', as: 'VanPopup' },
    VanForm: { source: 'vant', name: 'Form', as: 'VanForm' },
    VanTabbar: { source: 'vant', name: 'Tabbar', as: 'VanTabbar' }
  },
  components: [
    {
      name: 'VanButton',
      roles: ['button', 'primary-action', 'secondary-action'],
      props: {
        type: ['primary', 'success', 'default', 'danger', 'warning'],
        size: ['large', 'normal', 'small', 'mini'],
        round: 'boolean',
        disabled: 'boolean'
      },
      stylePolicy: {
        mode: 'theme-first',
        allowInlineStyle: false,
        allowSharedOverride: true,
        allowScopedClass: true,
        allowDeepSelector: false,
        allowedCssVars: [
          '--van-button-primary-background',
          '--van-button-border-radius',
          '--van-button-default-height'
        ]
      }
    },
    { name: 'VanField', roles: ['input', 'text-input'], props: { placeholder: 'string', disabled: 'boolean' } },
    {
      name: 'VanCell',
      roles: ['cell', 'list-row'],
      props: { title: 'string', value: 'string', label: 'string' },
      slots: [
        { name: 'title', accepts: ['text', 'icon-text'], regionHints: ['left', 'main'] },
        { name: 'value', accepts: ['text', 'tag', 'status'], regionHints: ['right'] },
        { name: 'label', accepts: ['text'], regionHints: ['below-title', 'subtitle'] },
        { name: 'right-icon', accepts: ['icon'], regionHints: ['far-right'] }
      ]
    },
    { name: 'VanCard', roles: ['card', 'panel'], props: { title: 'string', desc: 'string' } },
    { name: 'VanImage', roles: ['image'], props: { fit: ['contain', 'cover', 'fill', 'none', 'scale-down'] } },
    { name: 'VanTag', roles: ['tag', 'status'], props: { type: ['primary', 'success', 'danger', 'warning'] } },
    { name: 'VanBadge', roles: ['badge', 'notification-count'], props: { content: 'string' } },
    {
      name: 'VanList',
      roles: ['list'],
      props: { loading: 'boolean', finished: 'boolean' },
      slots: [{ name: 'default', accepts: ['list-row', 'card', 'text'], regionHints: ['body'] }]
    },
    {
      name: 'VanTabs',
      roles: ['tab'],
      props: { type: ['line', 'card'], sticky: 'boolean' },
      slots: [{ name: 'default', accepts: ['tab-pane'], regionHints: ['body'] }]
    },
    {
      name: 'VanPopup',
      roles: ['modal'],
      props: { show: 'boolean', position: ['center', 'top', 'bottom', 'left', 'right'] },
      slots: [{ name: 'default', accepts: ['text', 'form', 'container'], regionHints: ['body'] }]
    },
    {
      name: 'VanForm',
      roles: ['form'],
      props: { labelWidth: 'string' },
      slots: [{ name: 'default', accepts: ['input', 'button', 'form-field'], regionHints: ['body'] }]
    },
    {
      name: 'VanTabbar',
      roles: ['navigation'],
      props: { route: 'boolean', fixed: 'boolean' },
      slots: [{ name: 'default', accepts: ['tabbar-item', 'link', 'icon-text'], regionHints: ['body'] }]
    }
  ]
};
