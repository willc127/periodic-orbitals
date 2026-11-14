import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ButtonToggleModal } from './button-toggle-modal.component';

describe('ButtonToggleModal', () => {
  let component: ButtonToggleModal;
  let fixture: ComponentFixture<ButtonToggleModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ButtonToggleModal],
    }).compileComponents();

    fixture = TestBed.createComponent(ButtonToggleModal);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
