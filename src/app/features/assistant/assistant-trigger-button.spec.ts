import { TestBed } from '@angular/core/testing';
import { AssistantTriggerButton } from './assistant-trigger-button';

describe('AssistantTriggerButton', () => {
  function render(expanded = false) {
    TestBed.configureTestingModule({ imports: [AssistantTriggerButton] });
    const fixture = TestBed.createComponent(AssistantTriggerButton);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    return fixture;
  }

  it('is an icon button named "Assistant" that says whether the panel is open', () => {
    const fixture = render(true);
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Assistant');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('emits when pressed and takes focus back', () => {
    const fixture = render();
    let pressed = 0;
    fixture.componentInstance.activated.subscribe(() => pressed++);
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    button.click();
    expect(pressed).toBe(1);
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(button);
  });
});
