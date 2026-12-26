import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { TrainingService } from './training.service';

@Controller()
export class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get('workspaces/:id/training')
  overview(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.training.overview(u, id);
  }

  @Get('workspaces/:id/training/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query('tz') tz?: string) {
    return this.training.summary(u, id, tz);
  }

  /** Verlauf einer Übung: Bestwerte je Trainingstag */
  @Get('workspaces/:id/training/history/:exercise')
  history(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('exercise') exercise: string,
  ) {
    return this.training.history(u, id, exercise);
  }

  @Put('workspaces/:id/training/goal')
  @HttpCode(204)
  goal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.setGoal(u, id, body);
  }

  @Post('workspaces/:id/training/exercises')
  createExercise(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.createExercise(u, id, body);
  }

  @Patch('training/exercises/:id')
  @HttpCode(204)
  updateExercise(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.updateExercise(u, id, body);
  }

  @Delete('training/exercises/:id')
  @HttpCode(204)
  removeExercise(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.training.removeExercise(u, id);
  }

  @Post('workspaces/:id/training/plans')
  createPlan(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.createPlan(u, id, body);
  }

  @Patch('training/plans/:id')
  @HttpCode(204)
  updatePlan(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.updatePlan(u, id, body);
  }

  @Delete('training/plans/:id')
  @HttpCode(204)
  removePlan(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.training.removePlan(u, id);
  }

  /** Training beginnen, mit oder ohne Plan */
  @Post('workspaces/:id/training/start')
  start(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.start(u, id, body);
  }

  /** Freie Aktivität eintragen: Laufen, Radfahren, Schwimmen, Sport */
  @Post('workspaces/:id/training/activities')
  createActivity(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.createActivity(u, id, body);
  }

  @Get('training/workouts/:id')
  workout(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.training.workout(u, id);
  }

  @Patch('training/workouts/:id')
  @HttpCode(204)
  updateWorkout(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.updateWorkout(u, id, body);
  }

  /** Abschließen; erneutes Senden liefert dasselbe Ergebnis */
  @Post('training/workouts/:id/finish')
  @HttpCode(200)
  finish(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.training.finish(u, id, body);
  }

  @Delete('training/workouts/:id')
  @HttpCode(204)
  removeWorkout(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.training.removeWorkout(u, id);
  }
}
