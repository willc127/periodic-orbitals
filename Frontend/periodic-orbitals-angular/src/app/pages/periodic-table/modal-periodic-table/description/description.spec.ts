import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

import { Description } from './description.component';

describe('Description', () => {
  let component: Description;
  let fixture: ComponentFixture<Description>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Description],
      providers: [{ provide: MAT_DIALOG_DATA, useValue: {} }],
    })
    .compileComponents();

    fixture = TestBed.createComponent(Description);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
