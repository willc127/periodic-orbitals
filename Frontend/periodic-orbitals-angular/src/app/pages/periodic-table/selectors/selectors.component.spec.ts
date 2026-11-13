import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SelectorsComponent } from './selectors.component';

describe('SelectorsComponent', () => {
  let component: SelectorsComponent;
  let fixture: ComponentFixture<SelectorsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelectorsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SelectorsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should emit the element category while hovering over a selector', () => {
    const hoverCategoria = jasmine.createSpy('hoverCategoria');
    component.hoverCategoria.subscribe(hoverCategoria);

    const lanthanideSelector = fixture.nativeElement.querySelectorAll('.button-selector')[3] as HTMLButtonElement;
    lanthanideSelector.dispatchEvent(new Event('mouseenter'));
    expect(hoverCategoria).toHaveBeenCalledWith('Lanthanide');

    lanthanideSelector.dispatchEvent(new Event('mouseleave'));
    expect(hoverCategoria).toHaveBeenCalledWith(null);
  });
});
