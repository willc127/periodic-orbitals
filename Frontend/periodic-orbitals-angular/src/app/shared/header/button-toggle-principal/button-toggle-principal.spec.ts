import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ButtonTogglePrincipal } from './button-toggle-principal.component';

describe('ButtonTogglePrincipal', () => {
  let component: ButtonTogglePrincipal;
  let fixture: ComponentFixture<ButtonTogglePrincipal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ButtonTogglePrincipal],
    }).compileComponents();

    fixture = TestBed.createComponent(ButtonTogglePrincipal);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
